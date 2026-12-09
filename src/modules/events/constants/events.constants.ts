export const BLOCK_TYPES = [
  "text",
  "bullets",
  "image",
  "table",
  "code",
  "diff_summary",
  "options",
  "links",
  "pr_stack",
  "timeline",
  "compare",
] as const;

/** The kinds an agent or an orchestrator may raise. `permission` is raised by the
 * permission hook and `plan_review` by plan review; neither is made by hand. */
export const CREATABLE_KINDS = [
  "question",
  "go",
  "review",
  "manual_action",
  "general",
  "fyi",
] as const;

export const DEFAULT_PRIORITY = 2;

export const MAX_TITLE_CHARS = 90;
export const MAX_LINE_CHARS = 200;
export const MAX_BLOCKS = 12;
export const MAX_ASK_CHARS = 2000;
export const MAX_REASON_CHARS = 200;

export const EVENT_ID_PREFIX = "ev";

/** `event_wait` re-reads the event at least this often, so a missed wake-up costs half
 * a minute and not the whole wait. */
export const WAIT_POLL_MS = 30_000;

/** How long a delivery waits before it looks again, while its agent is in `event_wait`
 * (the wait takes the answer itself) or not at rest. */
export const DELIVERY_RETRY_MS = 1000;

/** The answer actions of the kinds that have no options block to choose from. */
export const KIND_ACTIONS = {
  review: ["approve", "changes"],
  manual_action: ["done", "cannot"],
  general: ["ok"],
} as const;

export const OPTION_ACTION = "option";
export const TEXT_ACTION = "text";

export const IMAGE_ID_PATTERN = /^[0-9a-f]{16}\.(png|jpg|gif|webp)$/;

/** What an event says when it ends without a person's answer. */
export const TERMINAL_RESOLVE_REASON = "answered in the terminal";

export const BOARD_ACTIVITY_LIMIT = 30;

/** The actions a permission event is answered with. `allow_always` also hands the
 * prompt's own suggestions back to Claude Code, which stores them as a rule. */
export const PERMISSION_ACTIONS = ["allow", "allow_always", "deny"] as const;

/** The wake an Ask raises for the orchestrator when its agent is gone: one per Ask. */
export const WAKE_ENTITY_ASK = "ask-on-gone-agent";
export const WAKE_REASON_ASK = "ask_on_gone_agent";
