import { z } from "zod";

import { JsonRecordSchema, JsonValueSchema } from "@/core/schemas/json.schema.ts";
import {
  ADOPT_STARTS,
  AGENT_STATES,
  ASK_PARTIES,
  DECLARATIONS,
  DELIVERY_VIAS,
  EVENT_ANSWERERS,
  EVENT_CREATORS,
  EVENT_KINDS,
  EVENT_RESOLVERS,
  EVENT_STATES,
  LEGACY_PERSON_ID,
  MESSAGE_ROUTES,
  PERSON_ID,
  PLAN_STATUSES,
} from "@/modules/journal/constants/journal.constants.ts";

const id = z.string().min(1);
const at = z.number().int().nonnegative();

/** One of `parties`, where the person's legacy id reads as `PERSON_ID`: the log is never
 * rewritten, so its old lines keep the id the person had when they were written. */
function partyOf<const T extends readonly [string, ...string[]]>(parties: T) {
  return z.preprocess(
    (value) => (value === LEGACY_PERSON_ID ? PERSON_ID : value),
    z.enum(parties),
  );
}

const answerer = partyOf(EVENT_ANSWERERS);
const resolver = partyOf(EVENT_RESOLVERS);
const askParty = partyOf(ASK_PARTIES);

/** One observation about an agent: a hook, a declaration it made, or something the
 * daemon found (a stalled tool, a lost terminal). The agent reducer decides what each
 * one does to the state. */
export const AgentSignalSchema = z.discriminatedUnion("kind", [
  /** `text`: the first characters of the prompt, to say why a person is active; absent
   * in events logged before it was recorded. */
  z.strictObject({
    kind: z.literal("prompt"),
    byPerson: z.boolean(),
    text: z.string().optional(),
  }),
  z.strictObject({ kind: z.literal("tool"), toolName: id }),
  z.strictObject({ kind: z.literal("ask"), question: z.string() }),
  z.strictObject({ kind: z.literal("planReview"), toolName: id }),
  z.strictObject({
    kind: z.literal("permission"),
    toolName: z.string(),
    detail: z.string(),
  }),
  /** `backgroundTasks`: how many tasks Claude still runs for the session at the Stop. */
  z.strictObject({
    kind: z.literal("stop"),
    backgroundTasks: z.number().int().min(0).default(0),
  }),
  z.strictObject({ kind: z.literal("stopBlocked") }),
  z.strictObject({
    kind: z.literal("subagent"),
    delta: z.union([z.literal(1), z.literal(-1)]),
  }),
  z.strictObject({
    kind: z.literal("session"),
    sessionId: id,
    transcriptPath: z.string().min(1).nullable(),
  }),
  z.strictObject({
    kind: z.literal("declare"),
    declaration: z.enum(DECLARATIONS),
    until: at.nullable(),
    note: z.string(),
  }),
  z.strictObject({ kind: z.literal("expect"), what: id, by: at }),
  /** A queue event now waits on a person for this agent: it is `waiting_person` until
   * `eventsCleared`, whatever tools it runs meanwhile. */
  z.strictObject({ kind: z.literal("eventOpened"), eventId: id, title: z.string() }),
  /** `restsAs`: where the agent goes when it was released because the plan it waited on
   * is gone, not answered: `turn_ended` when its last hook was a Stop. Without it the
   * agent goes back to `working`, as it does when its person answers. */
  z.strictObject({
    kind: z.literal("eventsCleared"),
    restsAs: z.enum(["working", "turn_ended"]).optional(),
  }),
  z.strictObject({ kind: z.literal("stalled"), toolUseId: id, detail: z.string() }),
  z.strictObject({ kind: z.literal("lost"), reason: id }),
]);

export type AgentSignal = z.infer<typeof AgentSignalSchema>;

/** How a Claude session is started, minus its session flag: the same spec starts it
 * new (`--session-id`) and again (`--resume`), so a restart passes every flag again. */
export const LaunchSchema = z.strictObject({
  command: z.array(id).min(1),
  flags: z.array(z.string()),
  cwd: id,
  env: z.record(id, z.string()),
});

export type Launch = z.infer<typeof LaunchSchema>;

/** A spawned agent's worktree: where it comes from and where it lands. */
export const AgentSpawnSchema = z.strictObject({
  repo: id,
  worktree: id,
  branch: id,
  base: id,
  services: z.string(),
  briefPath: id,
});

export type AgentSpawn = z.infer<typeof AgentSpawnSchema>;

const argv = z.array(z.string()).min(1);

export const AgentStateSchema = z.enum(AGENT_STATES);

/** The `declaration` and `expect` columns, decoded; anything else reads as none. */
export const DeclarationColumnSchema = z
  .strictObject({ kind: z.enum(DECLARATIONS), until: at.nullable(), note: z.string() })
  .nullable()
  .catch(null);

/** The `ended_with` column; anything else reads as none. */
export const EndedWithColumnSchema = z.enum(DECLARATIONS).nullable().catch(null);

export const LockHolderColumnSchema = z
  .strictObject({
    agentId: id,
    agentName: id,
    reason: z.string(),
    since: at,
    expiresAt: at,
    ttlMs: z.number().int().positive(),
  })
  .nullable()
  .catch(null);

export const LockQueueColumnSchema = z
  .array(
    z.strictObject({
      agentId: id,
      agentName: id,
      reason: z.string(),
      since: at,
      ttlMs: z.number().int().positive(),
    }),
  )
  .catch([]);

export const LaunchColumnSchema = LaunchSchema.nullable().catch(null);
export const ArgvColumnSchema = z.array(z.string()).nullable().catch(null);
export const ScopeColumnSchema = z.array(z.string()).catch([]);

export const ExpectationColumnSchema = z
  .strictObject({ what: id, by: at })
  .nullable()
  .catch(null);

const eventId = id;
const priority = z.union([z.literal(1), z.literal(2), z.literal(3)]);

export const PrioritySchema = priority;

export const EventKindSchema = z.enum(EVENT_KINDS);
export const EventStateSchema = z.enum(EVENT_STATES);
export const EventCreatorSchema = z.enum(EVENT_CREATORS);

export const EventAnswerInputSchema = z.strictObject({
  action: id,
  option: z.string().nullable(),
  text: z.string().nullable(),
  by: answerer,
  /** Absent in log lines written before an answer could keep the event open. */
  keepOpen: z.boolean().optional(),
});

export const AskMessageInputSchema = z.strictObject({
  id,
  from: askParty,
  to: askParty,
  text: z.string().min(1),
});

/** The plan behind a `plan_review` event: which review of which plan, where to open it,
 * and how that review stands. One event follows one plan across its versions. */
export const PlanRefSchema = z.strictObject({
  reviewId: id,
  planId: id,
  projectKey: id,
  version: z.number().int().positive(),
  url: z.string(),
  status: z.enum(PLAN_STATUSES),
});

/** The tool call behind a `permission` event. */
export const EventPermissionSchema = z.strictObject({
  toolName: z.string(),
  toolInput: JsonValueSchema,
  suggestions: z.array(JsonValueSchema),
});

/** The JSON columns of `queue_events`, decoded. Anything unreadable is treated as
 * absent, as for the agent columns. */
export const BlocksColumnSchema = z.array(JsonRecordSchema).catch([]);

export const PlanColumnSchema = PlanRefSchema.nullable().catch(null);

export const PermissionColumnSchema = EventPermissionSchema.nullable().catch(null);

export const AnswerColumnSchema = EventAnswerInputSchema.extend({
  at,
  deliveredAt: at.nullable(),
  via: z.enum(DELIVERY_VIAS).nullable(),
})
  .nullable()
  .catch(null);

export const ResolutionColumnSchema = z
  .strictObject({ by: resolver, reason: z.string(), at })
  .nullable()
  .catch(null);

export const AsksColumnSchema = z
  .array(AskMessageInputSchema.extend({ at, deliveredAt: at.nullable() }))
  .catch([]);

/** Every fact the log can hold. An event is never edited; a projection is whatever the
 * root reducer makes of the events in order. */
export const DomainEventSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("OrchestratorRegistered"),
    orchestratorId: id,
    name: id,
    terminalId: id.nullable(),
  }),
  z.strictObject({
    type: z.literal("WakeRaised"),
    orchestratorId: id,
    entity: id,
    entityVersion: z.number().int().nonnegative(),
    reason: id,
    body: z.string(),
  }),
  z.strictObject({
    type: z.literal("WakeMeRequested"),
    orchestratorId: id.nullable(),
    reason: id,
    dueAt: at,
  }),
  z.strictObject({
    type: z.literal("WakeMeFired"),
    orchestratorId: id.nullable(),
    reason: id,
    requestSeq: z.number().int().positive(),
  }),
  z.strictObject({ type: z.literal("WakesFlushDue"), orchestratorId: id }),
  z.strictObject({ type: z.literal("WakeChainDue"), orchestratorId: id }),
  z.strictObject({ type: z.literal("WakesAcked"), wakeIds: z.array(id).min(1) }),
  z.strictObject({ type: z.literal("TerminalBusy"), terminalId: id }),
  z.strictObject({ type: z.literal("TerminalAtRest"), terminalId: id }),
  /** The person typed to this terminal, or answered a question there: the start of its
   * window as a person is present. Only the log holds it; no entity changes. */
  z.strictObject({ type: z.literal("PersonActive"), terminalId: id }),
  z.strictObject({
    type: z.literal("OrchestratorTerminalLost"),
    orchestratorId: id,
    terminalId: id,
  }),
  z.strictObject({
    type: z.literal("AgentAdopted"),
    agentId: id,
    orchestratorId: id,
    name: id,
    terminalId: id,
    /** Absent in events logged before an adopted session could start at rest. */
    startsAs: z.enum(ADOPT_STARTS).default("working"),
  }),
  z.strictObject({ type: z.literal("AgentReleased"), agentId: id }),
  z.strictObject({ type: z.literal("AgentRenamed"), agentId: id, name: id }),
  z.strictObject({
    type: z.literal("OrchestratorRenamed"),
    orchestratorId: id,
    name: id,
  }),
  z.strictObject({
    type: z.literal("AgentObserved"),
    agentId: id,
    signal: AgentSignalSchema,
  }),
  z.strictObject({ type: z.literal("AgentDeadlineDue"), agentId: id }),
  z.strictObject({
    type: z.literal("OrchestratorCreated"),
    orchestratorId: id,
    name: id,
    home: id,
    workspace: id,
    scope: z.array(id),
    sessionId: id,
    launch: LaunchSchema,
  }),
  z.strictObject({
    type: z.literal("OrchestratorStarted"),
    orchestratorId: id,
    terminalId: id,
    spaceId: id,
    argv,
  }),
  z.strictObject({
    type: z.literal("OrchestratorStartFailed"),
    orchestratorId: id,
    error: z.string(),
    failures: z.number().int().positive(),
  }),
  z.strictObject({ type: z.literal("OrchestratorArchived"), orchestratorId: id }),
  z.strictObject({ type: z.literal("OrchestratorClosed"), orchestratorId: id }),
  z.strictObject({
    type: z.literal("AgentSpawnRequested"),
    agentId: id,
    orchestratorId: id,
    name: id,
    spawn: AgentSpawnSchema,
  }),
  z.strictObject({
    type: z.literal("AgentStarted"),
    agentId: id,
    terminalId: id,
    spaceId: id,
    sessionId: id,
    launch: LaunchSchema,
    argv,
  }),
  z.strictObject({
    type: z.literal("AgentClosed"),
    agentId: id,
    archivePath: id.nullable(),
  }),
  z.strictObject({
    type: z.literal("EventCreated"),
    eventId,
    kind: EventKindSchema,
    priority,
    title: z.string(),
    line: z.string(),
    blocks: z.array(JsonRecordSchema),
    orchestratorId: id,
    agentId: id.nullable(),
    terminalId: id.nullable(),
    createdBy: EventCreatorSchema,
    dedupeKey: id.nullable(),
    permission: EventPermissionSchema.nullable(),
    /** Absent in events logged before plan review reached the queue. */
    plan: PlanRefSchema.nullable().optional(),
  }),
  /** A `null` field is left as it was. */
  z.strictObject({
    type: z.literal("EventUpdated"),
    eventId,
    title: z.string().nullable(),
    line: z.string().nullable(),
    priority: priority.nullable(),
    blocks: z.array(JsonRecordSchema).nullable(),
    plan: PlanRefSchema.nullable().optional(),
  }),
  /** A plan sent back for changes comes back: the same event, open again, with the new
   * version's content. */
  z.strictObject({
    type: z.literal("EventReopened"),
    eventId,
    title: z.string(),
    line: z.string(),
    blocks: z.array(JsonRecordSchema),
    plan: PlanRefSchema,
  }),
  z.strictObject({
    type: z.literal("EventAnswered"),
    eventId,
    answer: EventAnswerInputSchema,
  }),
  z.strictObject({
    type: z.literal("AnswerDelivered"),
    eventId,
    via: z.enum(DELIVERY_VIAS),
  }),
  /** The answer was not delivered yet and the person took it back as work: once it reaches
   * the agent the event is handed back instead of resolved. */
  z.strictObject({ type: z.literal("AnswerKeptOpen"), eventId }),
  z.strictObject({
    type: z.literal("EventResolved"),
    eventId,
    by: resolver,
    reason: z.string(),
    /** The plan's new status, when the event is a plan and plan review decided it. */
    plan: PlanRefSchema.nullable().optional(),
  }),
  z.strictObject({
    type: z.literal("EventExpired"),
    eventId,
    by: resolver,
    reason: z.string(),
  }),
  z.strictObject({ type: z.literal("EventSnoozed"), eventId, until: at }),
  z.strictObject({ type: z.literal("EventSnoozeDue"), eventId }),
  z.strictObject({ type: z.literal("EventStaleDue"), eventId }),
  z.strictObject({ type: z.literal("EventKept"), eventId }),
  z.strictObject({ type: z.literal("EventRemoveDue"), eventId }),
  z.strictObject({ type: z.literal("EventPingDue"), eventId }),
  z.strictObject({
    type: z.literal("EventAsked"),
    eventId,
    message: AskMessageInputSchema,
  }),
  z.strictObject({ type: z.literal("AskDelivered"), eventId, askId: id }),
  /** The event leaves the person's queue for its agent (or orchestrator) to work on: the person
   * handed it back with an Ask, or the agent took their words as work. */
  z.strictObject({
    type: z.literal("EventHandedBack"),
    eventId,
    by: askParty,
  }),
  /** An event sat handed back for `events.handed_back_wake_h`: its orchestrator hears. */
  z.strictObject({ type: z.literal("EventHandBackDue"), eventId }),
  /** The open events and Ask threads of a released or closed agent go to the live agent
   * that took over its terminal (or, by hand, any live agent of the same orchestrator). */
  z.strictObject({
    type: z.literal("EventsReassigned"),
    fromAgentId: id,
    toAgentId: id,
  }),
  z.strictObject({ type: z.literal("EventDigestDue"), day: id }),
  /** Words from one party to another. A `null` agent id is the orchestrator. The
   * message gets the id `ms-<seq>`. */
  z.strictObject({
    type: z.literal("MessageSent"),
    orchestratorId: id,
    route: z.enum(MESSAGE_ROUTES),
    fromAgentId: id.nullable(),
    fromName: id,
    toAgentId: id.nullable(),
    toName: id,
    text: z.string().min(1),
  }),
  z.strictObject({
    type: z.literal("MessageDelivered"),
    messageId: id,
    via: z.enum(DELIVERY_VIAS),
  }),
  /** The orchestrator records what an agent may do. The grant gets the id `gr-<seq>`. */
  z.strictObject({
    type: z.literal("GrantRecorded"),
    orchestratorId: id,
    agentId: id,
    agentName: id,
    what: id,
    scope: z.string().nullable(),
    until: at.nullable(),
  }),
  /** An agent asks for a lock: it holds it at once if it is free, else it joins the line. */
  z.strictObject({
    type: z.literal("LockRequested"),
    orchestratorId: id,
    name: id,
    agentId: id,
    agentName: id,
    reason: z.string(),
    ttlMs: z.number().int().positive(),
  }),
  /** The holder gives the lock back, or a waiter leaves the line. */
  z.strictObject({
    type: z.literal("LockReleased"),
    orchestratorId: id,
    name: id,
    agentId: id,
  }),
  /** A holder's time is up: the lock is taken back and the next in line has it. */
  z.strictObject({ type: z.literal("LockExpiryDue"), orchestratorId: id, name: id }),
]);

export type DomainEvent = z.infer<typeof DomainEventSchema>;
export type DomainEventType = DomainEvent["type"];

/** What a `wake` outbox row carries: the wakes of one batch. */
export const WakeBatchPayloadSchema = z.strictObject({
  orchestratorId: id,
  wakeIds: z.array(id).min(1),
});

/** What a `telegram` outbox row carries. */
export const TelegramPayloadSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("not_answering"),
    orchestratorId: id,
    name: id,
    wakeCount: z.number().int().positive(),
    oldestAt: at,
  }),
  z.strictObject({
    kind: z.literal("orchestrator_lost"),
    orchestratorId: id,
    name: id,
    terminalId: id,
  }),
  /** A P1 or P2 event that waited too long; `pingNo` counts from 1. */
  z.strictObject({
    kind: z.literal("event_ping"),
    eventId,
    eventKind: EventKindSchema,
    priority,
    title: z.string(),
    line: z.string(),
    orchestratorId: id,
    agentId: id.nullable(),
    pingNo: z.number().int().positive(),
    createdAt: at,
  }),
  /** A line on an event's Ask thread that is for the person; sent only for an event that is
   * in the chat. */
  z.strictObject({ kind: z.literal("ask_reply"), eventId, askId: id }),
  z.strictObject({
    kind: z.literal("digest"),
    day: id,
    total: z.number().int().positive(),
    items: z.array(
      z.strictObject({
        eventId,
        eventKind: EventKindSchema,
        title: z.string(),
        orchestratorId: id,
        agentId: id.nullable(),
        createdAt: at,
      }),
    ),
  }),
]);

/** What a `worktree_job` outbox row carries: the agent whose worktree to make. */
export const WorktreeJobPayloadSchema = z.strictObject({ agentId: id });

/** What a `deliver_message` outbox row carries: an answer, or an Ask message when
 * `askId` is set, waits to reach whoever raised the event; or a message waits to reach
 * its recipient agent. */
export const DeliverMessagePayloadSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("event"),
    eventId,
    askId: id.nullable(),
  }),
  z.strictObject({ kind: z.literal("message"), messageId: id }),
]);

export type DeliverMessagePayload = z.infer<typeof DeliverMessagePayloadSchema>;
export type WakeBatchPayload = z.infer<typeof WakeBatchPayloadSchema>;
export type WorktreeJobPayload = z.infer<typeof WorktreeJobPayloadSchema>;
export type TelegramPayload = z.infer<typeof TelegramPayloadSchema>;
