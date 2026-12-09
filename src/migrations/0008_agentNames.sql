-- 0008_agent_names: an agent name is unique only among the orchestrator's live agents.
-- 0002 declared UNIQUE (orch_id, name) in the table itself, which SQLite cannot drop,
-- so the table is rebuilt with the same columns and a partial unique index in its
-- place: a released or closed agent keeps its row and its name, and the name is free
-- to use again. No other table references `agents`.
-- Never edit this file once it is committed: add 0009 instead. A quality test pins
-- its hash.

CREATE TABLE agents_new (
  id TEXT PRIMARY KEY,
  orch_id TEXT NOT NULL REFERENCES orchestrators(id),
  name TEXT NOT NULL,
  terminal_id TEXT,
  space_id TEXT,
  session_id TEXT,
  repo TEXT,
  worktree TEXT,
  branch TEXT,
  brief_path TEXT,
  labels TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(labels)),
  origin TEXT NOT NULL CHECK (origin IN ('spawned', 'adopted')),
  state TEXT NOT NULL,
  state_since INTEGER NOT NULL,
  deadline_at INTEGER,
  declaration TEXT,
  expect TEXT,
  running_subagents INTEGER NOT NULL DEFAULT 0,
  pending_tool TEXT,
  person_active_until INTEGER,
  line TEXT,
  phase INTEGER,
  version INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  closed_at INTEGER,
  transcript_path TEXT,
  stop_blocked INTEGER NOT NULL DEFAULT 0,
  held_by TEXT,
  base TEXT,
  services TEXT,
  launch TEXT CHECK (launch IS NULL OR json_valid(launch)),
  argv TEXT CHECK (argv IS NULL OR json_valid(argv)),
  archive_path TEXT
);

INSERT INTO agents_new (
  id, orch_id, name, terminal_id, space_id, session_id, repo, worktree, branch, brief_path,
  labels, origin, state, state_since, deadline_at, declaration, expect, running_subagents,
  pending_tool, person_active_until, line, phase, version, created_at, closed_at,
  transcript_path, stop_blocked, held_by, base, services, launch, argv, archive_path
)
SELECT
  id, orch_id, name, terminal_id, space_id, session_id, repo, worktree, branch, brief_path,
  labels, origin, state, state_since, deadline_at, declaration, expect, running_subagents,
  pending_tool, person_active_until, line, phase, version, created_at, closed_at,
  transcript_path, stop_blocked, held_by, base, services, launch, argv, archive_path
FROM agents;

DROP TABLE agents;
ALTER TABLE agents_new RENAME TO agents;

CREATE UNIQUE INDEX agents_live_terminal ON agents(terminal_id) WHERE closed_at IS NULL;
CREATE INDEX agents_orchestrator ON agents(orch_id, state);
CREATE UNIQUE INDEX agents_live_name ON agents(orch_id, name) WHERE closed_at IS NULL;
