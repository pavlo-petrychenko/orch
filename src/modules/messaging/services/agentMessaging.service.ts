import { Service } from "@/core/base/service.base.ts";
import type { MESSAGING_POLICIES } from "@/core/constants/protocol.constants.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { err, ok } from "@/core/utils/result.utils.ts";
import { EventsService, EventWaitersService } from "@/modules/events/index.ts";
import {
  AgentRepository,
  AppendService,
  entityKey,
  isFinal,
  type MessageRoute,
  messageTitle,
  oneLine,
  ProjectionsRepository,
  QueueEventRepository,
  relayWake,
  toOrchestratorWake,
} from "@/modules/journal/index.ts";
import {
  MAX_TITLE_CHARS,
  TO_ORCHESTRATOR,
} from "@/modules/messaging/constants/messaging.constants.ts";
import { WakesService } from "@/modules/wakes/index.ts";

/** One end of a message: an agent, or the orchestrator it belongs to (no agent id). */
export type Party = {
  readonly orchestratorId: string;
  readonly agentId: string | null;
  readonly name: string;
  readonly terminalId: string | null;
};

export type MessagingPolicy = (typeof MESSAGING_POLICIES)[number];

export type Sent = { readonly id: string; readonly route: MessageRoute };

const FYI_PRIORITY = 3;

function shortened(text: string): string {
  return text.length > MAX_TITLE_CHARS ? `${text.slice(0, MAX_TITLE_CHARS - 1)}…` : text;
}

/** Who may write to whom, and the writing itself. An agent writes to the orchestrator it
 * belongs to or, under that orchestrator's policy, to a sibling agent; the orchestrator
 * writes to any agent of its own. Nothing reaches another orchestrator's agents. */
export class AgentMessagingService extends Service {
  private readonly appender = this.makeService(AppendService);
  private readonly events = this.makeService(EventsService);
  private readonly wakes = this.makeService(WakesService);
  private readonly agents = this.makeRepository(AgentRepository);
  private readonly projections = this.makeRepository(ProjectionsRepository);
  private readonly queue = this.makeRepository(QueueEventRepository);
  private readonly waiters = this.makeShared(EventWaitersService);

  /** The agent or orchestrator the calling terminal is. Anyone else (the person at a plain
   * terminal) has no sender to speak as. */
  sender(tool: string): Result<Party, OperationError> {
    const caller = this.events.caller();
    const terminalId = this.ctx.caller.terminalId;
    if (caller.role === "person") {
      return err({
        code: "forbidden",
        message: `${tool} is for agents and orchestrators orch supervises; terminal ${terminalId ?? "(none)"} is not one`,
      });
    }
    const orchestrator = this.projections.orchestratorById(caller.orchestratorId);
    if (caller.role === "orchestrator") {
      return ok({
        orchestratorId: caller.orchestratorId,
        agentId: null,
        name: orchestrator?.name ?? caller.orchestratorId,
        terminalId: caller.terminalId,
      });
    }
    return ok({
      orchestratorId: caller.orchestratorId,
      agentId: caller.agentId,
      name: this.agents.byId(caller.agentId)?.name ?? caller.agentId,
      terminalId: caller.terminalId,
    });
  }

  /** The person's words to an orchestrator, or to one of its live agents: they travel as a
   * message from the configured `person.name`, so the orchestrator is woken or the agent is typed to as for
   * any other message. */
  sendFromPerson(
    orchestratorId: string,
    agentId: string | null,
    text: string,
  ): Result<Sent & { readonly to: string }, OperationError> {
    const orchestrator = this.projections.orchestratorById(orchestratorId);
    if (orchestrator === null || orchestrator.closedAt !== null) {
      return err({ code: "not_found", message: "that orchestrator is closed" });
    }
    const agent = agentId === null ? null : this.agents.byId(agentId);
    if (agent !== null && isFinal(agent.state)) {
      return err({ code: "conflict", message: `agent ${agent.name} is ${agent.state}` });
    }
    const sender: Party = {
      orchestratorId,
      agentId: null,
      name: this.config.person.nameAtStart,
      terminalId: null,
    };
    const recipient: Party = {
      orchestratorId,
      agentId: agent?.id ?? null,
      name: agent?.name ?? orchestrator.name,
      terminalId: agent?.terminalId ?? orchestrator.terminalId,
    };
    return ok({ ...this.send(sender, recipient, text), to: recipient.name });
  }

  /** Who `to` names for this sender: `orchestrator`, or a live agent of the sender's
   * own orchestrator by name or id. */
  recipient(sender: Party, to: string): Result<Party, OperationError> {
    if (to === TO_ORCHESTRATOR) {
      if (sender.agentId === null) {
        return err({
          code: "invalid_input",
          message: "you are the orchestrator; name one of your agents",
        });
      }
      const orchestrator = this.projections.orchestratorById(sender.orchestratorId);
      return ok({
        orchestratorId: sender.orchestratorId,
        agentId: null,
        name: orchestrator?.name ?? sender.orchestratorId,
        terminalId: orchestrator?.terminalId ?? null,
      });
    }
    const found =
      this.agents.byName(sender.orchestratorId, to) ??
      [this.agents.byId(to)].find(
        (byId) => byId?.orchestratorId === sender.orchestratorId,
      ) ??
      null;
    if (found === null) return this.missing(sender, to);
    if (found.id === sender.agentId) {
      return err({ code: "invalid_input", message: "that is you; name another agent" });
    }
    if (isFinal(found.state)) {
      return err({ code: "conflict", message: `agent ${found.name} is ${found.state}` });
    }
    return ok({
      orchestratorId: found.orchestratorId,
      agentId: found.id,
      name: found.name,
      terminalId: found.terminalId,
    });
  }

  /** How a message from `sender` to `recipient` travels. The orchestrator hears
   * everything addressed to it; an agent's words for a sibling go straight there only
   * when its orchestrator allows it. */
  routeOf(sender: Party, recipient: Party): MessageRoute {
    if (recipient.agentId === null) return "orchestrator";
    if (sender.agentId === null) return "direct";
    return this.policyOf(sender.orchestratorId) === "direct" ? "direct" : "relay";
  }

  /** The orchestrator's `messaging` setting; `via_orchestrator` when it has none. */
  policyOf(orchestratorId: string): MessagingPolicy {
    const name = this.projections.orchestratorById(orchestratorId)?.name;
    return (
      (name === undefined ? undefined : this.config.orchestrators.messaging[name]) ??
      "via_orchestrator"
    );
  }

  send(sender: Party, recipient: Party, text: string): Sent {
    const route = this.routeOf(sender, recipient);
    const sent = this.database.transaction(() => {
      const appended = this.appender.append(
        {
          type: "MessageSent",
          orchestratorId: sender.orchestratorId,
          route,
          fromAgentId: sender.agentId,
          fromName: sender.name,
          toAgentId: recipient.agentId,
          toName: recipient.name,
          text,
        },
        `message:${route}`,
      );
      const id = `ms-${appended.seq}`;
      this.tellOrchestrator(sender, recipient, route, id, text);
      this.record(sender, recipient, text);
      return { id, route };
    });
    if (route === "direct") this.interrupt(recipient.agentId);
    return sent;
  }

  private tellOrchestrator(
    sender: Party,
    recipient: Party,
    route: MessageRoute,
    id: string,
    text: string,
  ): void {
    if (route === "direct") return;
    const body =
      route === "relay"
        ? relayWake(sender.name, recipient.name, text)
        : toOrchestratorWake(sender.name, text);
    this.wakes.raise(sender.orchestratorId, entityKey("message", id), 0, body, "message");
  }

  /** Every message is an `fyi` event, so Activity shows it and the log keeps it. */
  private record(sender: Party, recipient: Party, text: string): void {
    const title = shortened(messageTitle(sender.name, recipient.name, text));
    this.events.create(
      {
        orchestratorId: sender.orchestratorId,
        agentId: sender.agentId,
        terminalId: sender.terminalId ?? "",
      },
      {
        kind: "fyi",
        priority: FYI_PRIORITY,
        title,
        line: title,
        blocks: [{ type: "text", text: oneLine(text) }],
        dedupeKey: null,
        permission: null,
      },
    );
  }

  /** A recipient blocked in `event_wait` takes the message as that call's result. */
  private interrupt(agentId: string | null): void {
    if (agentId === null) return;
    for (const event of this.queue.liveOfAgent(agentId)) this.waiters.wake(event.id);
  }

  private missing(sender: Party, to: string): Result<never, OperationError> {
    const elsewhere = this.agents
      .live()
      .some(
        (agent) =>
          (agent.name === to || agent.id === to) &&
          agent.orchestratorId !== sender.orchestratorId,
      );
    return err(
      elsewhere
        ? {
            code: "forbidden",
            message: `"${to}" belongs to another orchestrator; agents message only their own orchestrator's agents`,
          }
        : {
            code: "not_found",
            message: this.notFoundText(sender, to),
          },
    );
  }

  private notFoundText(sender: Party, to: string): string {
    const gone = this.agents.finalByName(sender.orchestratorId, to);
    return gone === null
      ? `no agent "${to}" in orchestrator ${sender.name}; use orchestrator to write to the orchestrator`
      : `no live agent "${to}" in orchestrator ${sender.name}: not found (${gone.state})`;
  }
}
