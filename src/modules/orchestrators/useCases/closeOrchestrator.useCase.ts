import { UseCase } from "@/core/base/useCase.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { joinAbs, tryAbsPath } from "@/core/utils/paths.utils.ts";
import { err, ok } from "@/core/utils/result.utils.ts";
import { ARCHIVE_DIRNAME } from "@/modules/agents/constants/agents.constants.ts";
import { OwnershipService } from "@/modules/agents/index.ts";
import {
  AgentRepository,
  AppendService,
  type Orchestrator,
  ProjectionsRepository,
} from "@/modules/journal/index.ts";
import type {
  CloseOrchestratorInput,
  CloseOrchestratorOutput,
} from "@/modules/orchestrators/schemas/closeOrchestrator.schema.ts";
import { TimerCancelService } from "@/modules/timers/index.ts";
import { WakesService } from "@/modules/wakes/index.ts";

type Outcome = Result<CloseOrchestratorOutput, OperationError>;

const AGENT_OPERATION = { release: "agents.release", close: "agents.close" } as const;

/** `orch close-orchestrator`: ends an orchestrator for good, in one order. Its live agents
 * are released or closed first (while it still exists to name them), then it is
 * archived and marked closed, its transcript is copied, its terminal killed and its
 * space closed, and its open wakes and `wake_me` timers are settled. Its open events
 * stay, to be resolved by the person. A step that fails is a note, never an abort, and
 * closing again does nothing. Works for one registered by hand too: it has no space
 * orch made, so only its terminal goes. */
export class CloseOrchestratorUseCase extends UseCase<CloseOrchestratorInput, Outcome> {
  private readonly projections = this.makeRepository(ProjectionsRepository);
  private readonly agents = this.makeRepository(AgentRepository);
  private readonly appender = this.makeService(AppendService);
  private readonly wakes = this.makeService(WakesService);
  private readonly timers = this.makeService(TimerCancelService);
  private readonly ownership = this.makeShared(OwnershipService);

  async execute(input: CloseOrchestratorInput): Promise<Outcome> {
    const orchestrator = this.projections.orchestratorByName(input.name);
    if (orchestrator === null) {
      return err({ code: "not_found", message: `no orchestrator named "${input.name}"` });
    }
    const summary: CloseOrchestratorOutput = {
      orchestratorId: orchestrator.id,
      name: orchestrator.name,
      alreadyClosed: false,
      agents: [],
      transcript: null,
      wakesAcked: 0,
      timersCancelled: 0,
      notes: [],
    };
    if (orchestrator.closedAt !== null) return ok({ ...summary, alreadyClosed: true });

    summary.agents = await this.settleAgents(orchestrator, input.agents, summary.notes);
    this.appender.append(
      { type: "OrchestratorClosed", orchestratorId: orchestrator.id },
      `${this.ctx.caller.scope}:close-orchestrator`,
    );
    this.ownership.invalidate();
    summary.transcript = await this.archiveTranscript(orchestrator, summary.notes);
    await this.endSession(orchestrator, summary.notes);
    summary.wakesAcked = this.ackWakes(orchestrator.id);
    summary.timersCancelled = this.timers.forOrchestrator(orchestrator.id);
    return ok(summary);
  }

  private async settleAgents(
    orchestrator: Orchestrator,
    mode: CloseOrchestratorInput["agents"],
    notes: string[],
  ): Promise<string[]> {
    const live = this.agents
      .live()
      .filter((agent) => agent.orchestratorId === orchestrator.id);
    const done: string[] = [];
    // One agent at a time: `agents.close` kills a terminal and archives a transcript.
    await live.reduce(
      (previous, agent) =>
        previous.then(async () => {
          const outcome = await this.ctx.registry.invokeOperation(this.ctx, {
            name: AGENT_OPERATION[mode],
            input: { agent: agent.id, orchestrator: orchestrator.name },
            caller: this.ctx.caller.scope,
            surface: "rpc",
          });
          if (outcome.ok)
            done.push(`${agent.name} ${mode === "close" ? "closed" : "released"}`);
          else notes.push(`agent ${agent.name} not ${mode}d: ${outcome.error.message}`);
        }),
      Promise.resolve(),
    );
    return done;
  }

  private async archiveTranscript(
    orchestrator: Orchestrator,
    notes: string[],
  ): Promise<string | null> {
    const managed = orchestrator.managed;
    const cwd = tryAbsPath(managed?.launch.cwd ?? "");
    if (managed === null || cwd === null) {
      notes.push("no transcript to archive: orch did not start it");
      return null;
    }
    const { claudeFiles } = this.gateways;
    const found = await claudeFiles.sessionTranscript(cwd, managed.sessionId);
    if (!found.ok || found.value === null) {
      notes.push("no transcript to archive");
      return null;
    }
    const destination = joinAbs(
      this.ctx.paths.home,
      ARCHIVE_DIRNAME,
      orchestrator.name,
      `orchestrator-${managed.sessionId}.jsonl`,
    );
    const copied = await claudeFiles.archiveTranscript(found.value, destination);
    if (copied.ok) return destination;
    notes.push(`transcript not archived: ${copied.error.message}`);
    return null;
  }

  private async endSession(orchestrator: Orchestrator, notes: string[]): Promise<void> {
    const { herdrApp, herdrCore } = this.gateways;
    if (orchestrator.terminalId !== null) {
      const killed = await herdrCore.terminalKill(orchestrator.terminalId);
      if (!killed.ok && killed.error.kind !== "not_found") {
        notes.push(
          `terminal ${orchestrator.terminalId} not killed: ${killed.error.message}`,
        );
      }
    }
    const spaceId = orchestrator.managed?.spaceId ?? null;
    if (spaceId === null) return;
    const closed = await herdrApp.spaceClose(spaceId);
    if (!closed.ok) notes.push(`space ${spaceId} not closed: ${closed.error.message}`);
  }

  private ackWakes(orchestratorId: string): number {
    const open = this.projections.openWakes(orchestratorId).map((wake) => wake.id);
    return this.wakes.ack(open, `${this.ctx.caller.scope}:close-orchestrator`).acked
      .length;
  }
}
