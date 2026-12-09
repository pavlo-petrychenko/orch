-- 0003_agent_signals: what the agent state machine keeps beyond 0002's columns: the
-- transcript the stall scan reads, the once-per-turn Stop gate, and the tool whose
-- result ends a wait.
-- Never edit this file once it is committed: add 0004 instead. A quality test pins
-- its hash.

ALTER TABLE agents ADD COLUMN transcript_path TEXT;
ALTER TABLE agents ADD COLUMN stop_blocked INTEGER NOT NULL DEFAULT 0;
ALTER TABLE agents ADD COLUMN held_by TEXT;

CREATE INDEX agents_orchestrator ON agents(orch_id, state);
