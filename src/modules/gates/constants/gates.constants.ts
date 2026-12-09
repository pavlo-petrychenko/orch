/** What the orchestrator is told when it tries to wait inside its own turn. */
export const ORCHESTRATOR_DENY_REASON = "orch wakes you; use orch wake_me";

/** The orchestrator's Stop is blocked at most this many times in a row for the same
 * wakes; then it may stop and the ack chain carries on. */
export const MAX_STOP_BLOCKS = 3;

export const CRON_CREATE_TOOL = "CronCreate";
export const BASH_TOOL = "Bash";
export const ASK_TOOL = "AskUserQuestion";

/** What the permission hook says when its wait ran out; the prompt is still on screen. */
export const PERMISSION_TIMEOUT_REASON =
  "nobody answered in time; the prompt is still open in the terminal";

/** What Claude Code tells the model when the person denies a permission without a reason. */
export const PERMISSION_DENIED_MESSAGE = "orch: The user denied this";

/** The most an event title or an option label shows of what an agent asked. */
export const MAX_TITLE_CHARS = 90;
export const MAX_LABEL_CHARS = 60;
export const MAX_DETAIL_CHARS = 300;
export const MAX_TEXT_CHARS = 2000;
export const MAX_CODE_CHARS = 3900;
export const OPTION_KEYS = ["A", "B", "C", "D"] as const;
export const PLAN_REVIEW_CHECK = "plan_review_check";
export const PLAN_REVIEW_SUBMIT = "plan_review_submit";

/** A background Bash command that only waits: a sleep, `hc wait`, or a poll loop. */
export const WAITING_COMMANDS: readonly RegExp[] = [
  /(^|[;&|(\s])sleep\s+\d/,
  /\bhc\s+wait\b/,
  /\b(while|until)\b[\s\S]*\bdo\b/,
  /(^|[;&|(\s])watch\s/,
];
