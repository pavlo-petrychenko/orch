export const SUCCESS_EXIT_CODE = 0;
/** A command ran and failed. */
export const FAILURE_EXIT_CODE = 1;
/** The command line itself was wrong: unknown command, bad arguments. Kept apart from
 * a command that ran and failed. */
export const ARGS_EXIT_CODE = 2;

/** A blocking tool call is given its longest wait plus this, so the tool ends its own
 * wait with a result instead of the client giving up first. */
export const LONG_CALL_MARGIN_S = 30;
export const MS_PER_SECOND = 1000;

/** The hook that blocks for the person's answer; every other hook answers at once. */
export const PERMISSION_REQUEST_EVENT = "PermissionRequest";

/** The blocking hook waits this much longer than the daemon does, so the daemon's own
 * timeout is the one that ends the wait. */
export const HOOK_WAIT_MARGIN_S = 15;

/** Herdr sets this in every terminal it owns; it is how a hook or an MCP server says
 * which terminal it speaks for. */
export const HC_TERMINAL_ID_ENV = "HC_TERMINAL_ID";
