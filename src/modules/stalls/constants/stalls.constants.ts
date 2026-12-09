/** Tools that legitimately run long with no result: subagents, monitors, workflows
 * (the rule of `~/.claude/tools/agent-stall-watchdog.py`). */
export const SKIPPED_TOOLS: readonly string[] = ["Agent", "Monitor", "Workflow"];

export const SCAN_EVERY_MS = 60_000;

/** A transcript file untouched for a day belongs to no running turn. */
export const TRANSCRIPT_MAX_AGE_MS = 86_400_000;

export const MAX_WHAT_CHARS = 200;

export const MS_PER_MINUTE = 60_000;
