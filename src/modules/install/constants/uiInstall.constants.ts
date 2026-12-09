/** Where `orch ui install` puts things, relative to the Herdr home. */
export const MOD_DIR = "mods/orch";
export const MOD_INSTALL_FILE = "mods/orch/install.json";
export const LAYOUT_FILE = "layouts/orch.json";
export const IMAGE_LINK = "data/orch-img";
export const KEYS_FILE = "keys.json";

/** In ORCH_HOME: what the last `orch ui install` wrote, for `--remove`. */
export const UI_RECORD_FILENAME = "ui-install.json";
export const UI_RECORD_VERSION = 1;

/** The keys orch adds. The toggle is global, so it works from any layout; Triage only
 * while the orch layout shows. */
export const UI_KEYS = [
  { section: "global", key: "cmd-shift-o", action: "mod.open:orch" },
  { section: "layout:orch", key: "cmd-e", action: "orch.triage" },
] as const;

export const HERDR_CHECK_TIMEOUT_MS = 30_000;
