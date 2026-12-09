/** A turn Claude Code starts by itself when a background task finishes. */
export const TASK_NOTIFICATION_PREFIX = "<task-notification>";

/** `SessionEnd` reasons followed by a new `SessionStart` in the same terminal. */
export const SESSION_CONTINUES: readonly string[] = ["clear", "resume", "compact"];

export const PERMISSION_PROMPT = "permission_prompt";

/** A tool input summary longer than this is cut. */
export const MAX_DETAIL_CHARS = 200;

/** Every hook answers within the socket timeout; this is what Claude Code waits at
 * most before it kills the hook process. */
export const HOOK_TIMEOUT_S = 5;

/** `PermissionRequest` blocks for the person's answer, up to `events.permission_wait_s`
 * (3000 s at most); Claude Code must not kill the hook before that. */
export const PERMISSION_TIMEOUT_S = 3600;

/** The head of a message `hc send` types into a terminal: who it comes from. */
export const HC_SENDER = /^\s*<hc from="([^"]+)">/;

/** How much of a prompt is kept to say why a person counts as active. */
export const PROMPT_HEAD_CHARS = 40;
