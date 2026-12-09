-- 0013_telegram_messages: which event or orchestrator each Telegram message orch sent is
-- about, so a reply to it (by Telegram's reply feature) maps to that event with no id
-- typed. This is not a projection: the log knows nothing of Telegram's message ids, so a
-- rebuild leaves the table alone. `html` is the text as sent, kept so a button press can
-- edit the message; `detail` holds the words of an answer for its confirmation message.
-- Never edit this file once it is committed: add 0014 instead. A quality test pins its
-- hash.

CREATE TABLE telegram_messages (
  message_id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('event', 'ask', 'confirm', 'system')),
  event_id TEXT,
  orch_id TEXT,
  html TEXT NOT NULL,
  detail TEXT,
  created_at INTEGER NOT NULL
);

CREATE INDEX telegram_messages_event ON telegram_messages (event_id, kind, message_id);
