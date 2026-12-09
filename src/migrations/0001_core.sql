-- 0001_core: the append-only event log, durable timers and the outbox.
-- Never edit this file once it is committed: add 0002 instead. A quality test pins
-- its hash.

CREATE TABLE events (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  type TEXT NOT NULL,
  entity TEXT NOT NULL,
  source TEXT NOT NULL,
  payload TEXT NOT NULL CHECK (json_valid(payload))
);

CREATE INDEX events_entity ON events(entity, seq);

CREATE TRIGGER events_no_update BEFORE UPDATE ON events
BEGIN
  SELECT RAISE(ABORT, 'events is append-only');
END;

CREATE TRIGGER events_no_delete BEFORE DELETE ON events
BEGIN
  SELECT RAISE(ABORT, 'events is append-only');
END;

CREATE TABLE timers (
  id TEXT PRIMARY KEY,
  due_at INTEGER NOT NULL,
  kind TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_version INTEGER NOT NULL,
  payload TEXT NOT NULL DEFAULT '{}',
  fired_at INTEGER
);

CREATE INDEX timers_due ON timers(due_at) WHERE fired_at IS NULL;

CREATE TABLE outbox (
  id TEXT PRIMARY KEY,
  channel TEXT NOT NULL CHECK (channel IN ('wake', 'telegram', 'deliver_message', 'worktree_job', 'herdr_status')),
  target TEXT NOT NULL,
  payload TEXT NOT NULL,
  dedup_key TEXT UNIQUE,
  attempts INTEGER NOT NULL DEFAULT 0,
  next_at INTEGER NOT NULL,
  sent_at INTEGER,
  acked_at INTEGER,
  failed_at INTEGER,
  last_error TEXT
);

CREATE INDEX outbox_due ON outbox(next_at) WHERE sent_at IS NULL AND failed_at IS NULL;

CREATE TABLE meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
