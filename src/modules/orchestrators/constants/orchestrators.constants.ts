/** Under `$ORCH_HOME`: one home folder per orchestrator. */
export const ORCHESTRATORS_DIRNAME = "orchestrators";

/** Inside an orchestrator's home. */
export const HOME_CLAUDE_MD = "CLAUDE.md";
export const HOME_TODO = "todo.md";
export const HOME_NOTES_DIRNAME = "notes";
export const HOME_BRIEFS_DIRNAME = "briefs";

/** Makes Claude Code load the CLAUDE.md of every `--add-dir`, so the orchestrator's
 * role file in its home loads while it works in the workspace. */
export const ADDITIONAL_DIRECTORIES_CLAUDE_MD =
  "CLAUDE_CODE_ADDITIONAL_DIRECTORIES_CLAUDE_MD";

/** An orchestrator's name is part of folder names and Herdr space names. */
export const ORCHESTRATOR_NAME = /^[a-z0-9][a-z0-9-]*$/;

/** How long after the first failed start the supervisor tries again; each further
 * failure doubles it, up to the cap. */
export const RESTART_RETRY_MS = 30_000;
export const RESTART_RETRY_MAX_MS = 300_000;

/** After this many failed starts in a row, Activity gets one `fyi` about it. */
export const START_FAILURES_BEFORE_FYI = 3;

/** The Claude CLI aliases `orch new --model` accepts. Without one, `orchestrators.extra_args`
 * in the config decides. */
export const ORCHESTRATOR_MODELS = ["opus", "fable"] as const;
