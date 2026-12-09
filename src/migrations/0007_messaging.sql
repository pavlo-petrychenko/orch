-- 0007_messaging: messages between agents, what an orchestrator lets an agent do (grants)
-- and the locks agents take on shared resources. The log's `events` table stays the
-- source of truth; these three are projections rebuilt from it. A message that has to be
-- delivered to an agent is a row here with `delivered_at` empty; a lock keeps its holder
-- and its queue as JSON because they are only ever read whole.
-- Never edit this file once it is committed: add 0008 instead. A quality test pins
-- its hash.

CREATE TABLE messages (
  id TEXT PRIMARY KEY,
  orch_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('message', 'notice')),
  route TEXT NOT NULL CHECK (route IN ('direct', 'relay', 'orchestrator')),
  from_agent_id TEXT,
  from_name TEXT NOT NULL,
  to_agent_id TEXT,
  to_name TEXT NOT NULL,
  text TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  delivered_at INTEGER,
  via TEXT
);

CREATE INDEX messages_pending ON messages(to_agent_id, created_at)
  WHERE route = 'direct' AND delivered_at IS NULL;
CREATE INDEX messages_orchestrator ON messages(orch_id, created_at);

CREATE TABLE grants (
  id TEXT PRIMARY KEY,
  orch_id TEXT NOT NULL,
  agent_id TEXT NOT NULL,
  agent_name TEXT NOT NULL,
  what TEXT NOT NULL,
  scope TEXT,
  until_at INTEGER,
  created_at INTEGER NOT NULL
);

CREATE INDEX grants_agent ON grants(agent_id, created_at);
CREATE INDEX grants_orchestrator ON grants(orch_id, created_at);

CREATE TABLE locks (
  orch_id TEXT NOT NULL,
  name TEXT NOT NULL,
  holder TEXT CHECK (holder IS NULL OR json_valid(holder)),
  queue TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(queue)),
  version INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (orch_id, name)
);
