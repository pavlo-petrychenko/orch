-- 0011_orchestrator_start_failure: why an orchestrator orch created did not start, and
-- how many starts failed in a row. The board shows it as `failed` with the error text;
-- a start that works clears all three columns.
-- Never edit this file once it is committed: add 0012 instead. A quality test pins its
-- hash.

ALTER TABLE orchestrators ADD COLUMN start_error TEXT;
ALTER TABLE orchestrators ADD COLUMN start_failures INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orchestrators ADD COLUMN start_failed_at INTEGER;
