-- 0005_queue: the person's event queue. One row per queue event; the log's `events` table
-- stays the source of truth and this projection is rebuilt from it. The blocks, the
-- answer, the resolution and the Ask thread are JSON, because the queue only ever
-- reads them whole.
-- Never edit this file once it is committed: add 0006 instead. A quality test pins
-- its hash.

CREATE TABLE queue_events (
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
  state TEXT NOT NULL CHECK (state IN ('open', 'snoozed', 'stale', 'answered', 'resolved', 'expired')),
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
  updated_at INTEGER NOT NULL
);

CREATE INDEX queue_events_live ON queue_events(priority, created_at)
  WHERE state IN ('open', 'snoozed', 'stale', 'answered');
CREATE INDEX queue_events_agent ON queue_events(agent_id, state);
CREATE INDEX queue_events_orchestrator ON queue_events(orch_id, state);
CREATE INDEX queue_events_dedupe ON queue_events(dedupe_key) WHERE dedupe_key IS NOT NULL;
