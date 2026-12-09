-- 0012_handed_back: a queue event can be `handed_back`: live, but with its agent or
-- orchestrator, not waiting on the person. SQLite cannot change a CHECK constraint in place,
-- so the projection is copied into a new table with the wider state list, and the
-- indexes are made again (the live index counts the new state as live).
-- Never edit this file once it is committed: add 0013 instead. A quality test pins its
-- hash.

CREATE TABLE queue_events_next (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  priority INTEGER NOT NULL CHECK (priority IN (1, 2, 3)),
  title TEXT NOT NULL,
  line TEXT NOT NULL,
  blocks TEXT NOT NULL CHECK (json_valid(blocks)),
  orch_id TEXT NOT NULL REFERENCES orchestrators(id),
  agent_id TEXT,
  terminal_id TEXT,
  created_by TEXT NOT NULL,
  dedupe_key TEXT,
  permission TEXT CHECK (permission IS NULL OR json_valid(permission)),
  state TEXT NOT NULL CHECK (state IN ('open', 'snoozed', 'stale', 'answered', 'handed_back', 'resolved', 'expired')),
  version INTEGER NOT NULL,
  snoozed_until INTEGER,
  stale_at INTEGER,
  stale_remove_at INTEGER,
  answer TEXT CHECK (answer IS NULL OR json_valid(answer)),
  resolution TEXT CHECK (resolution IS NULL OR json_valid(resolution)),
  asks TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(asks)),
  pings INTEGER NOT NULL DEFAULT 0,
  last_ping_at INTEGER,
  touched_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  plan TEXT CHECK (plan IS NULL OR json_valid(plan))
);

INSERT INTO queue_events_next (id, kind, priority, title, line, blocks, orch_id, agent_id,
  terminal_id, created_by, dedupe_key, permission, state, version, snoozed_until, stale_at,
  stale_remove_at, answer, resolution, asks, pings, last_ping_at, touched_at, created_at,
  updated_at, plan)
SELECT id, kind, priority, title, line, blocks, orch_id, agent_id, terminal_id, created_by,
  dedupe_key, permission, state, version, snoozed_until, stale_at, stale_remove_at, answer,
  resolution, asks, pings, last_ping_at, touched_at, created_at, updated_at, plan
FROM queue_events;

DROP TABLE queue_events;
ALTER TABLE queue_events_next RENAME TO queue_events;

CREATE INDEX queue_events_live ON queue_events(priority, created_at)
  WHERE state IN ('open', 'snoozed', 'stale', 'answered', 'handed_back');
CREATE INDEX queue_events_agent ON queue_events(agent_id, state);
CREATE INDEX queue_events_orchestrator ON queue_events(orch_id, state);
CREATE INDEX queue_events_dedupe ON queue_events(dedupe_key) WHERE dedupe_key IS NOT NULL;
CREATE INDEX queue_events_plan ON queue_events(dedupe_key, created_at) WHERE kind = 'plan_review';
