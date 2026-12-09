import type { JsonRecord, JsonValue } from "@/core/types/json.typedefs.ts";
import type {
  ASK_PARTIES,
  DELIVERY_VIAS,
  EVENT_ANSWERERS,
  EVENT_CREATORS,
  EVENT_KINDS,
  EVENT_RESOLVERS,
  EVENT_STATES,
  PLAN_STATUSES,
  PRIORITIES,
} from "@/modules/journal/constants/journal.constants.ts";

export type QueueEventKind = (typeof EVENT_KINDS)[number];
export type QueueEventState = (typeof EVENT_STATES)[number];
export type Priority = (typeof PRIORITIES)[number];
export type EventCreator = (typeof EVENT_CREATORS)[number];
export type EventAnswerer = (typeof EVENT_ANSWERERS)[number];
export type EventResolver = (typeof EVENT_RESOLVERS)[number];
export type DeliveryVia = (typeof DELIVERY_VIAS)[number];
export type AskParty = (typeof ASK_PARTIES)[number];

export type PlanStatus = (typeof PLAN_STATUSES)[number];

/** The plan a `plan_review` event follows: one review of it, its version, and where
 * plan review shows it. The event outlives the version. */
export type PlanRef = {
  readonly reviewId: string;
  readonly planId: string;
  readonly projectKey: string;
  readonly version: number;
  readonly url: string;
  readonly status: PlanStatus;
};

/** The tool call a `permission` event asks about, and the permissions Claude Code
 * offered to remember for it (echoed back on "Allow always"). */
export type EventPermission = {
  readonly toolName: string;
  readonly toolInput: JsonValue;
  readonly suggestions: readonly JsonValue[];
};

/** What the person (or their orchestrator) answered. `deliveredAt` is when it reached the
 * agent, and `via` how. `keepOpen`: the answer is work for the agent, not the decision,
 * so the event is handed back to it once delivered instead of resolved. */
export type EventAnswer = {
  readonly action: string;
  readonly option: string | null;
  readonly text: string | null;
  readonly by: EventAnswerer;
  readonly keepOpen?: boolean | undefined;
  readonly at: number;
  readonly deliveredAt: number | null;
  readonly via: DeliveryVia | null;
};

export type EventResolution = {
  readonly by: EventResolver;
  readonly reason: string;
  readonly at: number;
};

/** One message of the Ask thread. `to` is who must read it; `deliveredAt` is set once
 * a message for the agent or the orchestrator got to it. */
export type AskMessage = {
  readonly id: string;
  readonly from: AskParty;
  readonly to: AskParty;
  readonly text: string;
  readonly at: number;
  readonly deliveredAt: number | null;
};

/** One item of the person's queue. `version` grows on every change to its state or content
 * (not for an Ask message or a ping), so a timer keyed by `(event, version)` goes stale
 * exactly when what it guards changed. The blocks are kept as stored JSON: the `events`
 * module owns their schemas. */
export type QueueEvent = {
  readonly id: string;
  readonly kind: QueueEventKind;
  readonly priority: Priority;
  readonly title: string;
  readonly line: string;
  readonly blocks: readonly JsonRecord[];
  readonly orchestratorId: string;
  readonly agentId: string | null;
  /** The terminal that raised it: where its answer goes when no agent owns it. */
  readonly terminalId: string | null;
  readonly createdBy: EventCreator;
  readonly dedupeKey: string | null;
  readonly permission: EventPermission | null;
  /** Set on `plan_review` events only. */
  readonly plan: PlanRef | null;
  readonly state: QueueEventState;
  readonly version: number;
  readonly snoozedUntil: number | null;
  readonly staleAt: number | null;
  readonly staleRemoveAt: number | null;
  readonly answer: EventAnswer | null;
  readonly resolution: EventResolution | null;
  readonly asks: readonly AskMessage[];
  readonly pings: number;
  readonly lastPingAt: number | null;
  /** The last time the agent or the person touched it: the age the stale timer counts from. */
  readonly touchedAt: number;
  readonly createdAt: number;
  readonly updatedAt: number;
};

const FINAL_STATES: ReadonlySet<QueueEventState> = new Set(["resolved", "expired"]);

export function isFinalEvent(event: QueueEvent): boolean {
  return FINAL_STATES.has(event.state);
}

/** In the person's queue: waiting on them, snoozed, stale, or answered but not yet delivered. */
export function isLiveEvent(event: QueueEvent): boolean {
  return !isFinalEvent(event);
}

/** Open in the sense that matters to them: it needs an answer. */
export function isUnanswered(event: QueueEvent): boolean {
  return event.state === "open" || event.state === "snoozed" || event.state === "stale";
}

/** Still the person's to answer: unanswered, or handed back, where the person may still give the final
 * answer while the agent works. */
export function isAnswerable(event: QueueEvent): boolean {
  return isUnanswered(event) || event.state === "handed_back";
}

export function byPriorityThenAge(left: QueueEvent, right: QueueEvent): number {
  return (
    left.priority - right.priority ||
    left.createdAt - right.createdAt ||
    left.id.localeCompare(right.id)
  );
}
