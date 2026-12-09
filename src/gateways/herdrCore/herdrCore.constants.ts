export const HC_TERMINAL_SOCKET_ENV = "HC_TERMINAL_SOCKET";
export const XDG_STATE_HOME_ENV = "XDG_STATE_HOME";
/** `$XDG_STATE_HOME/herdr-core/default/default.sock`, where `hc` finds its core. */
export const DEFAULT_STATE_DIR = ".local/state";
export const SOCKET_SUBPATH = "herdr-core/default/default.sock";

export const CONNECT_TIMEOUT_MS = 2000;
export const CALL_TIMEOUT_MS = 5000;

export const STATUS_WORDS = ["idle", "working", "done", "blocked", "error"] as const;

/** The labels Herdr puts on every terminal: the space's id, and `<space> / <tab>`. */
export const SPACE_ID_LABEL = "herdr.space";
export const SPACE_NAME_LABEL = "where";
export const SPACE_NAME_SEPARATOR = " / ";

/** How a terminal that runs Claude Code shows: the `app` of its status record, or the
 * program it was started as. */
export const CLAUDE_APP = "claude-code";
export const CLAUDE_COMMAND = "claude";

/** The lines of Claude Code's folder-trust dialogs orch reads: one for the folder it
 * starts in, one for each `--add-dir` it has not been trusted with. A folder inside a
 * repository says "Yes, I trust this folder and its repository". */
export const TRUST_HEADERS: readonly string[] = [
  "Accessing workspace:",
  "Adding a new directory:",
];
export const TRUST_YES: readonly string[] = ["Yes, I trust this folder", "Yes, add it"];
export const TRUST_CURSOR = "❯";

/** How long the dialog takes to redraw after a key, before orch reads it again. */
export const TRUST_REDRAW_MS = 300;

/** Lines a trust dialog draws below its Yes option (the footer). */
export const TRUST_FOOTER_LINES = 2;
