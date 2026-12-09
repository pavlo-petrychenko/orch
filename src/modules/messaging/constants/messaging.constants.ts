/** The longest message text, in characters: it is typed into a terminal as one line. */
export const MAX_MESSAGE_CHARS = 4000;

/** The longest Activity title of a message; the full text stays in the event's block. */
export const MAX_TITLE_CHARS = 90;

export const MAX_REASON_CHARS = 200;

/** The `to` that means the orchestrator the sender belongs to. */
export const TO_ORCHESTRATOR = "orchestrator";

export const MS_PER_MINUTE = 60_000;

/** A queued agent's expectation runs this long past the moment its turn should come, so
 * the hand-over has time to reach it before the orchestrator is told it did not. */
export const QUEUE_GRACE_MS = 2 * MS_PER_MINUTE;
