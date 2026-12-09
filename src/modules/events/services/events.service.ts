import { Service } from "@/core/base/service.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { err, ok } from "@/core/utils/result.utils.ts";
import { AgentsService, newId, OwnershipService } from "@/modules/agents/index.ts";
import {
  EVENT_ID_PREFIX,
  WAKE_ENTITY_ASK,
  WAKE_REASON_ASK,
} from "@/modules/events/constants/events.constants.ts";
import { formatAskWake } from "@/modules/events/formatters/deliveryText.formatter.ts";
import { EventWaitersService } from "@/modules/events/services/eventWaiters.service.ts";
import type { AnswerDraft } from "@/modules/events/utils/answerParse.utils.ts";
import type { EventSource } from "@/modules/events/utils/eventView.utils.ts";
import {
  AgentRepository,
  AppendService,
  BLOCKING_EVENT_KINDS,
  type DeliveryVia,
  type DomainEvent,
  isAnswerable,
  isFinal,
  isFinalEvent,
  isUnanswered,
  type Message,
  type MessageVia,
  ProjectionsRepository,
  QueueEventRepository,
  type QueueEvent,
} from "@/modules/journal/index.ts";
import { OrchCommandService, WakesService } from "@/modules/wakes/index.ts";

/** Who raises an event, and where its answer goes: the agent's terminal, or the
 * orchestrator's own when no agent is involved. */
export type Raiser = {
  readonly orchestratorId: string;
  readonly agentId: string | null;
  readonly terminalId: string;
};

type Created = Extract<DomainEvent, { type: "EventCreated" }>;

/** What an event is made of; who raised it and how is the service's to say. */
export type Draft = Pick<
  Created,
  "kind" | "priority" | "title" | "line" | "blocks" | "dedupeKey" | "permission" | "plan"
>;

export type EventPatch = Omit<
  Extract<DomainEvent, { type: "EventUpdated" }>,
  "type" | "eventId"
>;

/** What a plan sent back for changes comes back with: the new version's content. */
export type PlanReopen = Omit<
  Extract<DomainEvent, { type: "EventReopened" }>,
  "type" | "eventId"
>;

export type Caller =
  | { readonly role: "person" }
  | {
      readonly role: "orchestrator";
      readonly orchestratorId: string;
      readonly terminalId: string;
    }
  | {
      readonly role: "agent";
      readonly orchestratorId: string;
      readonly agentId: string;
      readonly terminalId: string;
    };

/** What a create returns: the event, and whether a live one with the same dedupe key
 * was returned instead of a new one. */
export type Raised = { readonly event: QueueEvent; readonly deduped: boolean };

/** Where an agent goes when the event that held it ends without an answer. */
export type AgentRest = "working" | "turn_ended";

/** Who answers: the person from a plain terminal, or an orchestrator speaking for them. */
export type Answerer = "person" | "orchestrator";

type AnswerOf = Extract<DomainEvent, { type: "EventAnswered" }>["answer"];

/** The one way a queue event changes from outside the journal: every write appends a
 * domain event, wakes whoever waits on the event, and keeps the agent's own state in
 * step (`waiting_person` while a blocking event is open). A change the event's state
 * does not allow is an error, not a silent no-op. */
export class EventsService extends Service {
  private readonly appender = this.makeService(AppendService);
  private readonly events = this.makeRepository(QueueEventRepository);
  private readonly agents = this.makeRepository(AgentRepository);
  private readonly projections = this.makeRepository(ProjectionsRepository);
  private readonly agentsService = this.makeService(AgentsService);
  private readonly ownership = this.makeShared(OwnershipService);
  private readonly waiters = this.makeShared(EventWaitersService);
  private readonly wakes = this.makeService(WakesService);
  private readonly command = this.makeShared(OrchCommandService);

  /** Who is calling: an agent, an orchestrator, or (from a terminal orch does not own)
   * The person themselves. */
  caller(): Caller {
    const terminalId = this.ctx.caller.terminalId;
    const owner = terminalId === null ? null : this.ownership.ownerOf(terminalId);
    if (terminalId === null || owner === null) return { role: "person" };
    if (owner.role === "agent") {
      return {
        role: "agent",
        orchestratorId: owner.orchestratorId,
        agentId: owner.agentId,
        terminalId,
      };
    }
    return { role: "orchestrator", orchestratorId: owner.orchestratorId, terminalId };
  }

  /** The agent or orchestrator the calling terminal belongs to. */
  raiser(tool: string): Result<Raiser, OperationError> {
    const terminalId = this.ctx.caller.terminalId;
    const owner = terminalId === null ? null : this.ownership.ownerOf(terminalId);
    if (terminalId === null || owner === null) {
      return err({
        code: "forbidden",
        message: `${tool} is for agents and orchestrators orch supervises; terminal ${terminalId ?? "(none)"} is not one`,
      });
    }
    return ok({
      orchestratorId: owner.orchestratorId,
      agentId: owner.role === "agent" ? owner.agentId : null,
      terminalId,
    });
  }

  /** Who is acting on the person's side of the queue. An agent never is: its own answers
   * would close its own questions. */
  answerer(tool: string): Result<Answerer, OperationError> {
    const terminalId = this.ctx.caller.terminalId;
    const owner = terminalId === null ? null : this.ownership.ownerOf(terminalId);
    if (owner?.role === "agent") {
      return err({
        code: "forbidden",
        message: `${tool} is for the user and their orchestrator; agents raise events and wait for the answer`,
      });
    }
    return ok(owner === null ? "person" : "orchestrator");
  }

  /** The event, for a caller on the person's side of it: the person, or the orchestrator it
   * belongs to. Another orchestrator's events are not its to touch. */
  actable(
    tool: string,
    id: string,
  ): Result<{ event: QueueEvent; by: Answerer }, OperationError> {
    const by = this.answerer(tool);
    if (!by.ok) return by;
    const found = this.find(id);
    if (!found.ok) return found;
    const caller = this.caller();
    if (
      caller.role === "orchestrator" &&
      caller.orchestratorId !== found.value.orchestratorId
    ) {
      return err({
        code: "forbidden",
        message: `event ${id} belongs to another orchestrator`,
      });
    }
    return ok({ event: found.value, by: by.value });
  }

  find(id: string): Result<QueueEvent, OperationError> {
    const found = this.events.byId(id);
    return found === null
      ? err({ code: "not_found", message: `no event ${id}; orch queue lists them` })
      : ok(found);
  }

  /** The event if `raiser` raised it; any other caller may not change it. */
  owned(raiser: Raiser, id: string): Result<QueueEvent, OperationError> {
    const found = this.find(id);
    if (!found.ok) return found;
    const own =
      raiser.agentId === null
        ? found.value.agentId === null &&
          found.value.orchestratorId === raiser.orchestratorId
        : found.value.agentId === raiser.agentId;
    return own ? found : err({ code: "forbidden", message: `event ${id} is not yours` });
  }

  /** The event the caller may change or ask again: its own, or, for an orchestrator, one
   * of its agents' that is handed back. Handed back means the person's words were work, and
   * the agent may be gone by now: the orchestrator is the one left to ask them again. */
  updatable(raiser: Raiser, id: string): Result<QueueEvent, OperationError> {
    const own = this.owned(raiser, id);
    if (own.ok || raiser.agentId !== null) return own;
    const found = this.events.byId(id);
    const handedBackToMe =
      found !== null &&
      found.orchestratorId === raiser.orchestratorId &&
      found.state === "handed_back";
    return handedBackToMe ? ok(found) : own;
  }

  /** The event, for the one who replies on its Ask thread: the agent that raised it, or
   * the orchestrator it belongs to, whether its agent is live or gone. */
  askable(raiser: Raiser, id: string): Result<QueueEvent, OperationError> {
    if (raiser.agentId !== null) return this.owned(raiser, id);
    const found = this.find(id);
    if (!found.ok) return found;
    return found.value.orchestratorId === raiser.orchestratorId
      ? found
      : err({ code: "forbidden", message: `event ${id} is not yours` });
  }

  /** Whether the caller may close the event: the agent that raised it, the orchestrator
   * it belongs to, or the person. */
  mayClose(event: QueueEvent): boolean {
    const caller = this.caller();
    if (caller.role === "agent") return event.agentId === caller.agentId;
    if (caller.role === "orchestrator")
      return event.orchestratorId === caller.orchestratorId;
    return true;
  }

  sourceOf(event: QueueEvent): EventSource {
    const orchestrator = this.projections.orchestratorById(event.orchestratorId);
    const agent = event.agentId === null ? null : this.agents.byId(event.agentId);
    const gone = agent !== null && isFinal(agent.state) ? ` (${agent.state})` : "";
    return {
      orchestrator: orchestrator?.name ?? event.orchestratorId,
      agent: event.agentId === null ? null : `${agent?.name ?? event.agentId}${gone}`,
    };
  }

  /** Raises the event, or returns the live one with the same dedupe key. */
  create(raiser: Raiser, draft: Draft): Raised {
    const createdBy = raiser.agentId === null ? "orchestrator" : "agent";
    return this.raise(raiser, draft, createdBy, "event_create");
  }

  /** An event the permission hook raises for an agent: the agent did not ask for it. */
  createByHook(raiser: Raiser, draft: Draft): Raised {
    return this.raise(raiser, draft, "hook", "hook:event");
  }

  /** An event plan review raises for a plan an agent submitted: the agent did not ask
   * for it. A live one for the same dedupe key is returned instead. */
  createByPlanReview(raiser: Raiser, draft: Draft): Raised {
    return this.raise(raiser, draft, "plan_review", "plan:event");
  }

  /** A handed-back event that is updated is asked again: it waits on the person, and holds
   * its agent, from now. */
  update(event: QueueEvent, patch: EventPatch): Result<QueueEvent, OperationError> {
    if (!isUnanswered(event) && event.state !== "handed_back") return this.settled(event);
    const next = this.commit(
      { type: "EventUpdated", eventId: event.id, ...patch },
      event.id,
      "event_update",
    );
    if (event.state === "handed_back") this.holdAgent(next);
    return ok(next);
  }

  /** `keepOpen`: the answer is work for the agent, so once it is delivered the event is
   * handed back to it instead of resolved. */
  answer(
    event: QueueEvent,
    draft: AnswerDraft,
    by: Answerer,
    tool: string,
    keepOpen = false,
  ): Result<QueueEvent, OperationError> {
    if (!isAnswerable(event)) return this.settled(event);
    const answer: AnswerOf = keepOpen ? { ...draft, by, keepOpen } : { ...draft, by };
    const next = this.commit(
      { type: "EventAnswered", eventId: event.id, answer },
      event.id,
      tool,
    );
    this.releaseAgent(next);
    return ok(next);
  }

  /** An answer that has not reached its agent yet becomes work for it: once delivered
   * the event is handed back, as if it had been answered with `keepOpen`. An answer that
   * was delivered, or an event that is not answered, is left as it is. */
  keepAnswerOpen(event: QueueEvent): QueueEvent {
    return this.commit(
      { type: "AnswerKeptOpen", eventId: event.id },
      event.id,
      "event_keep_open",
    );
  }

  /** Why the event cannot be handed back, or null when it can: it must wait on the person
   * (or already be handed back), and be a kind the person answers here. */
  handBackRefusal(event: QueueEvent): OperationError | null {
    if (event.kind === "permission" || event.kind === "plan_review") {
      const where =
        event.kind === "permission" ? "with orch allow or orch deny" : "in plan review";
      return {
        code: "invalid_input",
        message: `a ${event.kind} event cannot be handed back: it is decided ${where}`,
      };
    }
    if (isUnanswered(event) || event.state === "handed_back") return null;
    return {
      code: "conflict",
      message: `event ${event.id} is ${event.state}; only an event that waits on the user can be handed back`,
    };
  }

  /** The event leaves the person's queue for its agent or orchestrator to work on, until it
   * is asked again (`update`) or resolved. */
  handBack(
    event: QueueEvent,
    by: "person" | "orchestrator" | "agent",
  ): Result<QueueEvent, OperationError> {
    const refusal = this.handBackRefusal(event);
    if (refusal !== null) return err(refusal);
    if (event.state === "handed_back") return ok(event);
    const next = this.commit(
      { type: "EventHandedBack", eventId: event.id, by },
      event.id,
      `event_hand_back:${by}`,
    );
    this.releaseAgent(next);
    return ok(next);
  }

  /** Closes the event for a reason; closing one that is closed already is not an error.
   * `restsAs` is where the agent it held goes, when the event is not one a person
   * answered. */
  resolve(
    event: QueueEvent,
    by: "person" | "orchestrator" | "agent" | "hook" | "plan_review",
    reason: string,
    plan: QueueEvent["plan"] = null,
    restsAs?: AgentRest,
  ): QueueEvent {
    if (isFinalEvent(event)) return event;
    const next = this.commit(
      { type: "EventResolved", eventId: event.id, by, reason, plan },
      event.id,
      `event_resolve:${by}`,
    );
    this.releaseAgent(next, restsAs);
    return next;
  }

  /** A plan that was sent back for changes and has come back: the same event, open,
   * with the agent held again. Any other event is left as it is. */
  reopen(event: QueueEvent, content: PlanReopen): QueueEvent {
    const next = this.commit(
      { type: "EventReopened", eventId: event.id, ...content },
      event.id,
      "plan:reopen",
    );
    if (next.state === "open") this.holdAgent(next);
    return next;
  }

  /** Ends a snooze before its time: the event waits on the person from now. */
  unsnooze(event: QueueEvent): QueueEvent {
    if (event.state !== "snoozed") return event;
    return this.commit(
      { type: "EventSnoozeDue", eventId: event.id },
      event.id,
      "plan:forward",
    );
  }

  expire(event: QueueEvent, by: "hook" | "timer", reason: string): QueueEvent {
    if (isFinalEvent(event)) return event;
    const next = this.commit(
      { type: "EventExpired", eventId: event.id, by, reason },
      event.id,
      `event_expire:${by}`,
    );
    this.releaseAgent(next);
    return next;
  }

  snooze(event: QueueEvent, until: number): Result<QueueEvent, OperationError> {
    if (!isUnanswered(event)) return this.settled(event);
    return ok(
      this.commit(
        { type: "EventSnoozed", eventId: event.id, until },
        event.id,
        "event_snooze",
      ),
    );
  }

  keep(event: QueueEvent): Result<QueueEvent, OperationError> {
    if (event.state !== "stale") {
      return err({
        code: "conflict",
        message: `event ${event.id} is ${event.state}, not stale; there is nothing to keep`,
      });
    }
    return ok(
      this.commit({ type: "EventKept", eventId: event.id }, event.id, "event_keep"),
    );
  }

  ask(
    event: QueueEvent,
    from: "person" | "orchestrator" | "agent",
    to: "person" | "orchestrator" | "agent",
    text: string,
  ): Result<{ event: QueueEvent; askId: string }, OperationError> {
    if (isFinalEvent(event)) return this.settled(event);
    const askId = `m${event.asks.length + 1}`;
    const next = this.commit(
      { type: "EventAsked", eventId: event.id, message: { id: askId, from, to, text } },
      event.id,
      "event_ask",
    );
    if (to === "agent") this.routeAskIfOwnerGone(next, askId);
    return ok({ event: this.events.byId(event.id) ?? next, askId });
  }

  /** How the event's agent left, or null when it is live or no agent owns the event. An
   * Ask for it cannot be typed to a terminal nobody reads. */
  goneOwnerOf(event: QueueEvent): string | null {
    if (event.agentId === null) return null;
    const agent = this.agents.byId(event.agentId);
    if (agent === null) return "unknown";
    return isFinal(agent.state) || agent.state === "lost" ? agent.state : null;
  }

  /** An unread Ask for an agent that is gone goes to the orchestrator as a wake, once:
   * the Ask counts as delivered and the wake is keyed by it. */
  routeAskIfOwnerGone(event: QueueEvent, askId: string): void {
    const gone = this.goneOwnerOf(event);
    const ask = event.asks.find((candidate) => candidate.id === askId);
    if (gone === null || ask === undefined || ask.deliveredAt !== null) return;
    if (ask.to !== "agent" || isFinalEvent(event)) return;
    const owner = event.agentId === null ? null : this.agents.byId(event.agentId);
    this.wakes.raise(
      event.orchestratorId,
      `${WAKE_ENTITY_ASK}:${event.id}:${askId}`,
      0,
      formatAskWake(
        event,
        ask,
        owner?.name ?? event.agentId ?? "",
        gone,
        this.command.command(),
        this.config.person,
      ),
      WAKE_REASON_ASK,
    );
    this.askDelivered(event, askId);
  }

  /** Every unread Ask for an agent that is gone, on any live event, goes to its
   * orchestrator: what was queued for a terminal that no longer exists. Returns how many. */
  rerouteStranded(): number {
    let routed = 0;
    for (const event of this.events.live(null)) {
      for (const ask of event.asks) {
        if (ask.to !== "agent" || ask.deliveredAt !== null) continue;
        if (this.goneOwnerOf(event) === null) continue;
        this.routeAskIfOwnerGone(event, ask.id);
        routed += 1;
      }
    }
    return routed;
  }

  delivered(event: QueueEvent, via: DeliveryVia): QueueEvent {
    return this.commit(
      { type: "AnswerDelivered", eventId: event.id, via },
      event.id,
      `deliver:${via}`,
    );
  }

  /** A message or a notice reached its recipient. An agent that waited on something
   * outside it (a lock it queued for) has what it waited for, so it is back to work. */
  noteDelivered(message: Message, via: MessageVia): void {
    this.appender.append(
      { type: "MessageDelivered", messageId: message.id, via },
      `deliver:${via}`,
    );
    const agent = message.toAgentId === null ? null : this.agents.byId(message.toAgentId);
    if (agent?.state === "waiting_external" && message.kind === "notice") {
      this.agentsService.observe(
        agent,
        { kind: "prompt", byPerson: false },
        "message:delivered",
      );
    }
  }

  askDelivered(event: QueueEvent, askId: string): QueueEvent {
    return this.commit(
      { type: "AskDelivered", eventId: event.id, askId },
      event.id,
      "deliver:ask",
    );
  }

  /** Lets the agent out of `waiting_person` once none of its events still wait on a
   * person. Called when an event stops waiting, however it ended. */
  releaseAgent(event: QueueEvent, restsAs?: AgentRest): void {
    if (event.agentId === null || !BLOCKING_EVENT_KINDS.includes(event.kind)) return;
    const stillWaiting = this.events
      .liveOfAgent(event.agentId)
      .some((other) => BLOCKING_EVENT_KINDS.includes(other.kind) && isUnanswered(other));
    if (stillWaiting) return;
    const agent = this.agents.byId(event.agentId);
    if (agent !== null) {
      this.agentsService.observe(
        agent,
        restsAs === undefined
          ? { kind: "eventsCleared" }
          : { kind: "eventsCleared", restsAs },
        "event:cleared",
      );
    }
  }

  private raise(
    raiser: Raiser,
    draft: Draft,
    createdBy: Created["createdBy"],
    source: string,
  ): Raised {
    const live =
      draft.dedupeKey === null ? null : this.events.liveByDedupeKey(draft.dedupeKey);
    if (live !== null) return { event: live, deduped: true };
    const id = newId(
      EVENT_ID_PREFIX,
      this.gateways.clock.nowMs(),
      (candidate) => this.events.byId(candidate) !== null,
    );
    const event = this.commit(
      {
        type: "EventCreated",
        eventId: id,
        ...draft,
        orchestratorId: raiser.orchestratorId,
        agentId: raiser.agentId,
        terminalId: raiser.terminalId,
        createdBy,
      },
      id,
      source,
    );
    if (BLOCKING_EVENT_KINDS.includes(event.kind)) this.holdAgent(event);
    return { event, deduped: false };
  }

  /** Puts the agent that raised a blocking event in `waiting_person`. Raising does it;
   * this is for an event that was raised while the agent was elsewhere. */
  holdAgent(event: QueueEvent): void {
    if (event.agentId === null) return;
    const agent = this.agents.byId(event.agentId);
    if (agent !== null) {
      this.agentsService.observe(
        agent,
        { kind: "eventOpened", eventId: event.id, title: event.title },
        "event:opened",
      );
    }
  }

  private settled(event: QueueEvent): Result<never, OperationError> {
    return err({
      code: "conflict",
      message: `event ${event.id} is already ${event.state}`,
    });
  }

  private commit(event: DomainEvent, id: string, source: string): QueueEvent {
    const appended = this.appender.append(event, `${this.ctx.caller.scope}:${source}`);
    this.waiters.wake(id);
    const next = appended.state.events.get(id) ?? this.events.byId(id);
    if (next === null) throw new Error(`event ${id} is missing after ${event.type}`);
    return next;
  }
}
