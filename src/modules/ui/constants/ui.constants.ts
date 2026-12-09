/** Herdr's own default home, and the variable that moves it (as Herdr reads it). */
export const HERDR_HOME_ENV = "HERDR_APP_HOME";
export const DEFAULT_HERDR_HOME = "~/.config/herdr-app";

/** The names orch installs under in a Herdr home: mod `orch`, layout `orch`. */
export const MOD_NAME = "orch";
export const LAYOUT_NAME = "orch";

/** The program that drives a running Herdr window. */
export const HERDR_APP_BIN = "herdr-app";
export const HERDR_CALL_TIMEOUT_MS = 10_000;

/** Opening the `orch` mod with no role is the toggle: it remembers the shown layout and
 * switches to `orch`, or back to the remembered one. `mod.open` needs no shown copy of
 * the mod, so the same key works from any layout. */
export const TOGGLE_COMMAND = "mod.open";
export const TOGGLE_ARGS = JSON.stringify({ name: MOD_NAME });
