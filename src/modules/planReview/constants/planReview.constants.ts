/** The queue event of one plan is found by this dedupe key plus the plan's id. */
export const PLAN_DEDUPE_PREFIX = "plan:";

/** A plan waiting for a decision is a P2: The person is asked, but nothing is on fire. */
export const PLAN_PRIORITY = 2;

export const PLAN_LINK_LABEL = "Open in plan review";
export const PLAN_LINK_KIND = "plan_review";

/** The wake entities: one per event, versioned with the event, so a wake is never
 * raised twice for the same change. */
export const WAKE_ENTITY_DECISION = "plan-decision";
export const WAKE_ENTITY_REVIEW = "plan-review";
export const WAKE_REASON_DECISION = "plan_decision";
export const WAKE_REASON_REVIEW = "plan_to_review";

/** The tool name a plan submit calls, whatever the MCP server is named. */
export const MS_PER_SECOND = 1000;
export const MS_PER_MINUTE = 60_000;

/** A line in the log longer than this is not one of ours; it is skipped. */
export const MAX_LINE_CHARS = 65_536;

/** A plan's title in a wake or a list is cut to this. */
export const TITLE_CHARS = 80;

/** A title the log carries is cut to this; the reconcile cuts its own the same. */
export const LOG_TITLE_CHARS = 200;

export const MS_PER_HOUR = 3_600_000;

/** How much of the end of an agent's transcript the reconcile reads to see whether the
 * agent moved on after a plan. A check that waits for days is a call made long before
 * the end of a busy session, so this is large; the file is read whole either way. */
export const TRANSCRIPT_TAIL_BYTES = 64_000_000;

/** How many of an agent's latest hook signals are looked at to tell where it rests. */
export const HOOK_SIGNALS_LOOKED_AT = 50;
