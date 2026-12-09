/** Bumped on any incompatible change to the socket protocol; `hello` rejects a
 * client that speaks another number. */
export const PROTOCOL_VERSION = 1;

/** Who is calling an operation. An operation lists the scopes allowed to call it. */
export const CALLER_SCOPES = ["orchestrator", "agent", "person", "daemon"] as const;

/** How an orchestrator lets its agents message each other: through the orchestrator,
 * which is asked to pass it on, or straight to the other agent. */
export const MESSAGING_POLICIES = ["via_orchestrator", "direct"] as const;

/** Where an operation is reachable from. `mcp` implies `rpc`: an MCP tool call is
 * forwarded to the daemon. */
export const SURFACES = ["cli", "rpc", "mcp"] as const;

export const ERROR_CODES = [
  "invalid_input",
  "forbidden",
  "not_found",
  "conflict",
  "unavailable",
  "protocol_mismatch",
  "internal",
] as const;

/** The Claude Code hook events orch listens to. */
export const HOOK_EVENTS = [
  "SessionStart",
  "UserPromptSubmit",
  "PreToolUse",
  "PostToolUse",
  "Notification",
  "PermissionRequest",
  "Stop",
  "SubagentStart",
  "SubagentStop",
  "SessionEnd",
] as const;

/** Who opened a socket connection. */
export const CLIENT_KINDS = ["cli", "mcp", "hook", "daemon"] as const;

export const LOG_LEVELS = ["debug", "info", "warn", "error"] as const;
