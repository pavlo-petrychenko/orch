-- 0010_orchestrator_closed: when an orchestrator was closed for good (`orch
-- close-orchestrator`): archived, its terminal killed and its space closed. The board
-- drops it, and its open events say the orchestrator is closed.
-- Never edit this file once it is committed: add 0011 instead. A quality test pins its
-- hash.

ALTER TABLE orchestrators ADD COLUMN closed_at INTEGER;
