import { Service } from "@/core/base/service.base.ts";
import type {
  HerdrEvent,
  HerdrSubscription,
} from "@/gateways/herdrCore/herdrCore.typedefs.ts";
import {
  LABEL_AGENT,
  LABEL_ORCHESTRATOR,
  LABEL_OWNER,
  RECONCILE_EVERY_MS,
  TERMINAL_GONE_EVENTS,
} from "@/modules/agents/constants/agents.constants.ts";
import { AgentsService } from "@/modules/agents/services/agents.service.ts";
import { OwnershipService } from "@/modules/agents/services/ownership.service.ts";
import {
  type Agent,
  AgentRepository,
  AppendService,
  entityKey,
  type Orchestrator,
  ProjectionsRepository,
} from "@/modules/journal/index.ts";
import { WakesService } from "@/modules/wakes/index.ts";

/** `removed` is a terminal Herdr no longer knows (`hc rm`); `gone` one it still lists
 * but that finished (or that someone else's session now holds under the id). */
type Liveness = "alive" | "gone" | "removed" | "unknown";

const isGone = (liveness: Liveness): boolean =>
  liveness === "gone" || liveness === "removed";

/** Notices terminals that went away. Herdr pushes the exit of a labelled terminal
 * (`events.subscribe` per orchestrator), and every 30 s each live agent's and each
 * orchestrator's terminal is checked with `terminal.get`, which also covers an exit
 * the stream missed. An agent whose terminal is gone becomes `lost`, and a lost agent
 * whose terminal Herdr no longer lists at all is released: nobody can come back to it,
 * and the orchestrator hears once. An orchestrator
 * whose terminal is gone pages Telegram, since nothing can wake it. If Herdr does not
 * answer at all, nothing is marked: a dead core is not a dead terminal. */
export class TerminalWatchService extends Service {
  readonly name = "terminals";
  private readonly agentsService = this.makeService(AgentsService);
  private readonly agents = this.makeRepository(AgentRepository);
  private readonly projections = this.makeRepository(ProjectionsRepository);
  private readonly appender = this.makeService(AppendService);
  private readonly wakes = this.makeService(WakesService);
  private readonly ownership = this.makeShared(OwnershipService);
  private readonly subscriptions = new Map<string, HerdrSubscription>();
  private dueAt = 0;

  nextDueAt(): number | null {
    return this.dueAt;
  }

  async tick(): Promise<void> {
    const now = this.gateways.clock.nowMs();
    if (now < this.dueAt) return;
    this.dueAt = now + RECONCILE_EVERY_MS;
    await this.subscribeAll();
    await this.reconcile();
  }

  stop(): void {
    for (const subscription of this.subscriptions.values()) subscription.close();
    this.subscriptions.clear();
  }

  /** Asks Herdr about each watched terminal, one at a time. */
  async reconcile(): Promise<void> {
    const agents = this.agents.live().filter((agent) => agent.terminalId !== "");
    const orchestrators = this.projections
      .orchestrators()
      .filter((orchestrator) => orchestrator.terminalId !== null);
    await agents.reduce(
      (previous, agent) =>
        previous.then(async () => {
          const liveness = await this.liveness(agent.terminalId, LABEL_AGENT, agent.id);
          if (agent.state === "lost") {
            if (liveness === "removed") this.releaseRemoved(agent);
          } else if (isGone(liveness)) {
            this.markLost(agent, "its terminal is gone");
          }
        }),
      Promise.resolve(),
    );
    await orchestrators.reduce(
      (previous, orchestrator) =>
        previous.then(async () => {
          const terminalId = orchestrator.terminalId ?? "";
          const liveness = await this.liveness(
            terminalId,
            LABEL_ORCHESTRATOR,
            orchestrator.id,
          );
          if (isGone(liveness)) {
            this.orchestratorLost(orchestrator, terminalId);
          }
        }),
      Promise.resolve(),
    );
  }

  /** What Herdr pushes: the exit of a terminal orch labelled. */
  onEvent(event: HerdrEvent): void {
    const terminalId = event.terminalId;
    if (terminalId === null || !TERMINAL_GONE_EVENTS.includes(event.kind)) return;
    const agent = this.agents.byTerminal(terminalId);
    if (agent?.state === "lost") {
      if (event.kind === "removed") this.releaseRemoved(agent);
    } else if (agent !== null) {
      this.markLost(agent, `its terminal ${event.kind}`);
    }
    const orchestrator = this.projections.orchestratorByTerminal(terminalId);
    if (orchestrator !== null) this.orchestratorLost(orchestrator, terminalId);
  }

  private markLost(agent: Agent, reason: string): void {
    this.gateways.logger.warn(
      `agent ${agent.name} (${agent.terminalId}) lost: ${reason}`,
    );
    this.agentsService.observe(agent, { kind: "lost", reason }, "daemon:terminals");
  }

  /** The terminal is not in Herdr any more, so there is nothing to label or to kill:
   * the agent is released and the orchestrator is told once, because the lost wake it
   * already got named a terminal that is no longer anywhere. */
  private releaseRemoved(agent: Agent): void {
    this.gateways.logger.warn(
      `agent ${agent.name} (${agent.terminalId}) released: its terminal was removed`,
    );
    const appended = this.appender.append(
      { type: "AgentReleased", agentId: agent.id },
      "daemon:terminals",
    );
    this.ownership.invalidate();
    this.wakes.raise(
      agent.orchestratorId,
      entityKey("agent", agent.id),
      appended.state.agents.get(agent.id)?.version ?? agent.version + 1,
      `${agent.name} released: its terminal was removed`,
      "released",
    );
  }

  private orchestratorLost(orchestrator: Orchestrator, terminalId: string): void {
    this.gateways.logger.warn(
      `orchestrator ${orchestrator.name} lost its terminal ${terminalId}`,
    );
    this.appender.append(
      { type: "OrchestratorTerminalLost", orchestratorId: orchestrator.id, terminalId },
      "daemon:terminals",
    );
    this.ownership.invalidate();
  }

  /** After a reboot Herdr hands out terminal ids again, so a live terminal under a
   * stored id is someone else's unless it still carries orch's label. A terminal with
   * no labels at all predates labelling and is taken at its word. */
  private async liveness(
    terminalId: string,
    label: string,
    id: string,
  ): Promise<Liveness> {
    const found = await this.gateways.herdrCore.terminalGet(terminalId);
    if (found.ok) {
      const labels = found.value.labels;
      const theirs = Object.keys(labels).length > 0 && labels[label] !== id;
      return found.value.live && !theirs ? "alive" : "gone";
    }
    return found.error.kind === "not_found" ? "removed" : "unknown";
  }

  private async subscribeAll(): Promise<void> {
    const wanted = this.projections.orchestrators().flatMap((orchestrator) => [
      {
        key: `${LABEL_OWNER}:${orchestrator.id}`,
        labels: { [LABEL_OWNER]: orchestrator.id },
      },
      {
        key: `${LABEL_ORCHESTRATOR}:${orchestrator.id}`,
        labels: { [LABEL_ORCHESTRATOR]: orchestrator.id },
      },
    ]);
    await wanted.reduce(
      (previous, { key, labels }) => previous.then(() => this.subscribe(key, labels)),
      Promise.resolve(),
    );
  }

  private async subscribe(key: string, labels: Record<string, string>): Promise<void> {
    if (this.subscriptions.has(key)) return;
    const opened = await this.gateways.herdrCore.subscribe(labels, (event) => {
      try {
        this.onEvent(event);
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        this.gateways.logger.error(`terminals: event failed: ${reason}`);
      }
    });
    if (opened.ok) this.subscriptions.set(key, opened.value);
  }
}
