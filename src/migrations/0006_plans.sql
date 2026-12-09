-- 0006_plans: plan review reaches the queue. A `plan_review` event follows one plan
-- across its versions, so the review it points at is a JSON column on its row (like
-- `permission`); the log stays the source of truth. `plan_log_cursor` is where orch
-- stopped reading agent-plan-review's events.jsonl: the file's identity and the byte
-- offset after the last whole line handled. It is read state, not derived from the log.
-- Never edit this file once it is committed: add 0007 instead. A quality test pins
-- its hash.

ALTER TABLE queue_events ADD COLUMN plan TEXT CHECK (plan IS NULL OR json_valid(plan));

CREATE INDEX queue_events_plan ON queue_events(dedupe_key, created_at) WHERE kind = 'plan_review';

CREATE TABLE plan_log_cursor (
  path TEXT PRIMARY KEY,
  file_id TEXT NOT NULL,
  byte_offset INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
