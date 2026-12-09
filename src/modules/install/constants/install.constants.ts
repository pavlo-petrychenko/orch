/** The MCP server name: its tools reach Claude as `mcp__orch__<tool>`. */
export const MCP_SERVER_NAME = "orch";

/** Allows every orch tool, so an agent in default mode is not prompted for
 * `orch_status_set`. */
export const MCP_PERMISSION = "mcp__orch";

export const DEFAULT_SETTINGS_FILE = "~/.claude/settings.json";
export const DEFAULT_MCP_FILE = "~/.claude.json";
export const DEFAULT_LAUNCHD_DIR = "~/Library/LaunchAgents";

export const LAUNCHD_LABEL = "dev.orch.orchd";
export const LAUNCHD_LOG_FILENAME = "launchd.log";

export const RECORD_VERSION = 1;

/** A word made only of these needs no shell quotes. */
export const SHELL_SAFE = /^[A-Za-z0-9_/.:=@%+,-]+$/;
