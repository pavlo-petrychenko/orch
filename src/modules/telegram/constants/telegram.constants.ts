export const ONE_SECOND_MS = 1000;
export const ONE_MINUTE_MS = 60_000;

/** One `getUpdates` call waits this long for an update; Telegram answers sooner when one
 * comes. */
export const POLL_TIMEOUT_S = 25;

/** A poll that answers with nothing faster than this is not a long poll (a proxy, a
 * mock): the next one waits out the rest, so the loop never spins. */
export const MIN_POLL_MS = 1000;

/** After a failed poll the wait starts here and doubles, up to the cap. */
export const BACKOFF_FIRST_MS = 2000;
export const BACKOFF_MAX_MS = 300_000;

/** The `meta` row that holds the id of the next update to ask Telegram for. */
export const META_TELEGRAM_OFFSET = "telegram_offset";

/** What a confirmation or a refusal shows of the words: a line, not the whole answer. */
export const CONFIRM_TEXT_CHARS = 60;

/** Telegram cuts a button's toast at 200 characters. */
export const TOAST_CHARS = 180;

/** A confirmation that the local rate limit holds back is sent after this wait at most;
 * a longer wait drops it. */
export const CONFIRM_MAX_WAIT_MS = 5000;

/** Telegram refuses a button's `callback_data` over this many bytes. */
export const CALLBACK_DATA_MAX_BYTES = 64;

/** Prefix of every message orch writes about itself, as opposed to an event or the words
 * of an agent. */
export const SYSTEM_PREFIX = "⚙️ orch";

/** What a message about an event ends with, by what the person can do with it. */
export const REPLY_HINT = "Reply to answer in your own words";
export const THREAD_HINT = "Reply to continue the thread";
export const THREAD_BUTTONS_HINT = "Reply to continue the thread · use buttons to answer";
export const SYSTEM_REPLY_HINT = "Reply to write to";

/** How long orch remembers which event a Telegram message was about. */
export const MESSAGE_KEEP_MS = 30 * 86_400_000;

/** A button's label is cut to this many characters. */
export const BUTTON_LABEL_CHARS = 48;

export const DEFAULT_TEST_TEXT = "orch: Telegram send works";

/** How an event shows in its message: an icon and a name for the first line, and what to
 * do when a reply cannot answer it. */
export const EVENT_KIND_STYLES = {
  question: { icon: "❓", label: "Question", hint: REPLY_HINT },
  permission: {
    icon: "🔐",
    label: "Permission",
    hint: "Allow or deny it in the orch queue",
  },
  plan_review: { icon: "📝", label: "Plan review", hint: "Decide it in plan review" },
  go: { icon: "🚀", label: "Go", hint: REPLY_HINT },
  review: { icon: "🔎", label: "Review", hint: REPLY_HINT },
  manual_action: { icon: "🛠", label: "Manual action", hint: REPLY_HINT },
  general: { icon: "📣", label: "General", hint: REPLY_HINT },
  fyi: { icon: "ℹ️", label: "FYI", hint: "Open it in the orch queue" },
} as const;

/** What the buttons of a kind that has no options block answer with, and how each shows
 * on the button and in "You chose". `reply` marks an action that needs words. */
export const KIND_BUTTONS = {
  manual_action: [
    { key: "done", label: "Done" },
    { key: "cannot", label: "Can't" },
  ],
  review: [
    { key: "approve", label: "Accept" },
    { key: "changes", label: "Changes" },
  ],
  general: [{ key: "ok", label: "Got it" }],
} as const;

/** The action whose button asks for words instead of answering. */
export const NEEDS_WORDS_KEY = "changes";

/** The callback data of the button that turns a free-text answer into keep-open. */
export const KEEP_OPEN_CALLBACK = "k";

/** How long that button works after the answer. */
export const KEEP_OPEN_WINDOW_MS = 600_000;

export const KEEP_OPEN_LABEL = "↩ Keep open instead";

/** What the agent is told when the answer already reached it. */
export const KEEP_OPEN_FOLLOW_UP = "keep this open, it needs work first";

/** The most of an event's text a message shows, and of an agent's words. */
export const CONTEXT_CHARS = 600;
export const AGENT_TEXT_CHARS = 3000;
