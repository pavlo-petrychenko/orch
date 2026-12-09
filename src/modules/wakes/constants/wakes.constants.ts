/** Herdr statuses in which a Claude session waits for input. Claude Code reports `done`
 * after every finished turn and `idle` only at start or after an interrupt. */
export const SENDABLE_STATUSES: readonly string[] = ["idle", "done"];

/** What Claude Code says while it is `working` only because tasks it moved to the
 * background still run ("1 MCP task still running"). The turn is over and the prompt
 * is empty, so typing is safe. A subagent or a tool call has other words. */
export const BACKGROUND_TASKS_MSG =
  /^\d+ (?:MCP |background |shell )?tasks? still running$/i;

/** How long a row may be deferred before it is reported as stuck. */
export const STALE_DEFERRAL_MS = 600_000;

/** Wake reason for a row that cannot be delivered. */
export const DELIVERY_STUCK_REASON = "delivery_stuck";

/** Wake entity for a stuck row; with the version 1 it makes one wake per row. */
export const DELIVERY_STUCK_ENTITY = "outbox";

/** Default `reason` of a wake raised without one. */
export const DEFAULT_REASON = "wake";

/** A wake body longer than this is cut, so one wake cannot flood the message. */
export const MAX_BODY_CHARS = 300;

export const ACK_TOOL = "orch_wake_ack";

export const MS_PER_SECOND = 1000;

/** How long a typed text is remembered as orch's own, to tell it from a person. */
export const SENT_TEXT_TTL_MS = 120_000;
