-- 0002_projections: the first projections of the event log (orchestrators, agents,
-- wakes and their ack chains, terminal rest), and a way to drop an outbox row.
-- Never edit this file once it is committed: add 0003 instead. A quality test pins
-- its hash.

CREATE TABLE orchestrators (
  id TEXT PRIMARY KEY,
  name TEXT UNIQUE NOT NULL,
  home TEXT,
  scope TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(scope)),
  session_id TEXT,
  terminal_id TEXT,
  space_id TEXT,
  state TEXT NOT NULL DEFAULT 'running' CHECK (state IN ('starting', 'running', 'restarting', 'archived')),
  plan_review INTEGER NOT NULL DEFAULT 0,
  agent_messaging TEXT NOT NULL DEFAULT 'via_orchestrator',
  status_line TEXT,
  summary TEXT,
  version INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX orchestrators_terminal ON orchestrators(terminal_id);

CREATE TABLE agents (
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
  UNIQUE (orch_id, name)
);

CREATE UNIQUE INDEX agents_live_terminal ON agents(terminal_id) WHERE closed_at IS NULL;

-- A wake is deduplicated by the (entity, version) that raised it.
CREATE TABLE wakes (
  id TEXT PRIMARY KEY,
  orch_id TEXT NOT NULL REFERENCES orchestrators(id),
  reason TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_version INTEGER NOT NULL,
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  delivered_at INTEGER,
  acked_at INTEGER,
  sends INTEGER NOT NULL DEFAULT 0,
  version INTEGER NOT NULL DEFAULT 0,
  UNIQUE (entity, entity_version)
);

CREATE INDEX wakes_open ON wakes(orch_id, created_at) WHERE acked_at IS NULL;

-- One ack chain per orchestrator: when it started and how far it got.
CREATE TABLE wake_chains (
  orch_id TEXT PRIMARY KEY REFERENCES orchestrators(id),
  started_at INTEGER,
  step INTEGER NOT NULL DEFAULT 0,
  pings INTEGER NOT NULL DEFAULT 0,
  version INTEGER NOT NULL DEFAULT 0
);

-- The last of Stop or UserPromptSubmit seen for a terminal.
CREATE TABLE terminal_rest (
  terminal_id TEXT PRIMARY KEY,
  state TEXT NOT NULL CHECK (state IN ('busy', 'at_rest')),
  changed_at INTEGER NOT NULL,
  version INTEGER NOT NULL DEFAULT 0
);

-- A row that no longer needs sending (its wakes were acked, or a later row covers it).
ALTER TABLE outbox ADD COLUMN dropped_at INTEGER;
