-- 0004_lifecycle: what orch needs to start, restart and close the sessions it owns:
-- an orchestrator's workspace, launch spec and last argv, and a spawned agent's base,
-- services, launch spec, last argv and archived transcript.
-- Never edit this file once it is committed: add 0005 instead. A quality test pins
-- its hash.

ALTER TABLE orchestrators ADD COLUMN workspace TEXT;
ALTER TABLE orchestrators ADD COLUMN launch TEXT CHECK (launch IS NULL OR json_valid(launch));
ALTER TABLE orchestrators ADD COLUMN argv TEXT CHECK (argv IS NULL OR json_valid(argv));
ALTER TABLE orchestrators ADD COLUMN archived_at INTEGER;

ALTER TABLE agents ADD COLUMN base TEXT;
ALTER TABLE agents ADD COLUMN services TEXT;
ALTER TABLE agents ADD COLUMN launch TEXT CHECK (launch IS NULL OR json_valid(launch));
ALTER TABLE agents ADD COLUMN argv TEXT CHECK (argv IS NULL OR json_valid(argv));
ALTER TABLE agents ADD COLUMN archive_path TEXT;
