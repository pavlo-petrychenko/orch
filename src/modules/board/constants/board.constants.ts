/** The shape version of `board.json` and the event files; a UI reads it first. */
export const BOARD_VERSION = 1;

export const BOARD_FILE = "board.json";
export const BOARD_EVENTS_DIR = "events";
export const JSON_SUFFIX = ".json";
export const TEMP_SUFFIX = ".tmp";

/** What the Activity list holds: events that ended in the last day, newest first. */
export const ACTIVITY_WINDOW_MS = 86_400_000;
export const ACTIVITY_LIMIT = 30;

/** `board.json` is written again at least this often even when nothing changed, with a
 * new `writtenAt`, so a UI can tell a quiet daemon from a dead one. */
export const BOARD_HEARTBEAT_MS = 30_000;

/** An orchestrator whose terminal says nothing yet (no prompt or Stop seen). */
export const ORCHESTRATOR_STATUSES = ["working", "idle", "unknown", "failed"] as const;
