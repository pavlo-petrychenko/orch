import type { JsonValue } from "@/core/types/json.typedefs.ts";
import type {
  OUTBOX_CHANNELS,
  TIMER_KINDS,
} from "@/modules/journal/constants/journal.constants.ts";
import type { Agent } from "@/modules/journal/entities/agent.entity.ts";
import type { Grant } from "@/modules/journal/entities/grant.entity.ts";
import type { Message } from "@/modules/journal/entities/message.entity.ts";
import type { Orchestrator } from "@/modules/journal/entities/orchestrator.entity.ts";
import type { QueueEvent } from "@/modules/journal/entities/queueEvent.entity.ts";
import type { Lock } from "@/modules/journal/entities/resourceLock.entity.ts";
import type { TerminalRest } from "@/modules/journal/entities/terminalRest.entity.ts";
import type { Wake } from "@/modules/journal/entities/wake.entity.ts";
import type { WakeChain } from "@/modules/journal/entities/wakeChain.entity.ts";
import type { DomainEvent } from "@/modules/journal/schemas/domainEvent.schema.ts";

export type OutboxChannel = (typeof OUTBOX_CHANNELS)[number];
export type TimerKind = (typeof TIMER_KINDS)[number];

/** The entities one reduction sees. On append it is the slice the event touches; on
 * rebuild it is everything. A reducer returns a new object for each entity it changes
 * and keeps the old object for each it does not. */
export type DomainState = {
  readonly orchestrators: ReadonlyMap<string, Orchestrator>;
  readonly chains: ReadonlyMap<string, WakeChain>;
  readonly wakes: ReadonlyMap<string, Wake>;
  readonly terminals: ReadonlyMap<string, TerminalRest>;
  readonly agents: ReadonlyMap<string, Agent>;
  readonly events: ReadonlyMap<string, QueueEvent>;
  readonly messages: ReadonlyMap<string, Message>;
  readonly grants: ReadonlyMap<string, Grant>;
  /** Keyed by `lockKey(orchestratorId, name)`. */
  readonly locks: ReadonlyMap<string, Lock>;
};

/** A durable timer to schedule. When it fires and the entity is still at
 * `entityVersion`, `event` is appended. */
export type TimerEffect = {
  readonly kind: "timer";
  readonly timerKind: TimerKind;
  readonly dueAt: number;
  readonly entity: string;
  readonly entityVersion: number;
  readonly event: DomainEvent;
};

export type OutboxEffect = {
  readonly kind: "outbox";
  readonly channel: OutboxChannel;
  readonly target: string;
  readonly payload: JsonValue;
  readonly nextAt: number;
};

export type Effect = TimerEffect | OutboxEffect;

export type ReduceResult = {
  readonly state: DomainState;
  readonly effects: readonly Effect[];
};

export type StoredEvent = {
  readonly seq: number;
  readonly at: number;
  readonly source: string;
  readonly event: DomainEvent;
};

/** The ack-chain and coalescing timings, in milliseconds. */
export type WakeTimings = {
  readonly coalesceMs: number;
  readonly resendOffsetsMs: readonly number[];
  readonly telegramAfterMs: number;
  readonly repeatEveryMs: number;
};

/** How long a person counts as present in an agent after typing to it, and how long a
 * `background` declaration without `until` lasts. */
export type AgentTimings = {
  readonly personActiveMs: number;
  readonly backgroundDefaultMs: number;
  /** How long a spawned agent's worktree job may take, and then its session start. */
  readonly worktreeTimeoutMs: number;
  readonly spawnMs: number;
};

/** When a queue event pings Telegram (`pingAfterMs` by priority; null means never, P3
 * has the digest instead), how often at most, and when it goes stale and is removed. */
export type EventTimings = {
  readonly pingAfterMs: Readonly<Record<1 | 2 | 3, number | null>>;
  readonly maxPings: number;
  readonly staleGeneralMs: number;
  readonly staleOtherMs: number;
  readonly removeAfterMs: number;
  /** How long an event may sit handed back before its orchestrator is woken. */
  readonly handedBackWakeMs: number;
};

export type JournalTimings = WakeTimings & AgentTimings & EventTimings;

export type ChainStepAction = "resend" | "telegram";

export type AppendResult = {
  readonly seq: number;
  readonly state: DomainState;
  readonly timerIds: readonly string[];
  readonly outboxIds: readonly string[];
};

export type RebuildCounts = {
  readonly events: number;
  readonly orchestrators: number;
  readonly wakes: number;
  readonly chains: number;
  readonly terminals: number;
  readonly agents: number;
  readonly queueEvents: number;
};
