-- 0009_person_prompt: why an agent counts as person-active, and how its turn ended.
-- `person_prompt_at` / `person_prompt_text` are the time and first characters of the
-- prompt that opened the person window; `ended_with` is the declaration (`done` or
-- `need_orchestrator`) that ended the turn, which the window never holds back.
-- Windows opened before this migration came from prompts the daemon could not tell from
-- a person's, among them the orchestrator's own `hc send` messages, and their text was
-- never recorded; so each is ended here instead of holding wakes until it runs out.
-- Never edit this file once it is committed: add 0010 instead. A quality test pins its
-- hash.

ALTER TABLE agents ADD COLUMN person_prompt_at INTEGER;
ALTER TABLE agents ADD COLUMN person_prompt_text TEXT;
ALTER TABLE agents ADD COLUMN ended_with TEXT;

UPDATE agents SET person_active_until = NULL WHERE person_active_until IS NOT NULL;
