/** The Herdr labels orch puts on the terminals it owns. Removing a label is setting it
 * to the empty string. */
export const LABEL_ORCHESTRATOR = "orch.orchestrator";
export const LABEL_OWNER = "orch.owner";
export const LABEL_AGENT = "orch.agent";

/** The label Herdr itself puts on every terminal: the id of the space it sits in. */
export const LABEL_SPACE = "herdr.space";

/** How often the daemon checks that every live agent's terminal still exists. */
export const RECONCILE_EVERY_MS = 30_000;

/** Herdr event kinds that mean a terminal's program is gone. */
export const TERMINAL_GONE_EVENTS: readonly string[] = ["finished", "removed", "lost"];

export const MS_PER_HOUR = 3_600_000;
export const MS_PER_MINUTE = 60_000;

/** How often the screen is read for the trust dialog after a start. */
export const TRUST_POLL_MS = 1000;

/** Statuses Claude Code reports once it is past the trust dialog. */
export const TRUST_SETTLED_STATUSES: readonly string[] = ["idle", "working", "done"];

/** How often the dispatcher asks again about a running worktree job. */
export const WORKTREE_POLL_MS = 1000;

/** Lines of a failed worktree command the orchestrator's wake carries. */
export const WORKTREE_TAIL_LINES = 5;

export const MS_PER_SECOND = 1000;

/** Under `$ORCH_HOME`: closed agents' transcripts, per orchestrator. */
export const ARCHIVE_DIRNAME = "archive";
