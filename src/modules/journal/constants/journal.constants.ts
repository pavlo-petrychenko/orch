/** The prefix of an entity key (`wake:wk-12`). A timer stores the key and version of
 * the entity it belongs to; it does nothing if that entity moved on. */
export const ENTITY_KINDS = [
  "orch",
  "wake",
  "chain",
  "terminal",
  "agent",
  "wakeme",
  "event",
  "digest",
  "lock",
  "message",
] as const;

/** Kinds whose timers always fire: a `wake_me` belongs to no changing entity. */
export const UNVERSIONED_ENTITY_KINDS: readonly string[] = ["wakeme", "digest"];

export const OUTBOX_CHANNELS = [
  "wake",
  "telegram",
  "worktree_job",
  "deliver_message",
] as const;

export const TIMER_KINDS = [
  "wake.flush",
  "wake.chain",
  "wake_me",
  "agent.deadline",
  "event.stale",
  "event.ping",
  "event.snooze",
  "event.remove",
  "event.handback",
  "lock.expiry",
] as const;

/** Every state an agent can be in. `working`, `released` and `closed` have no
 * deadline. */
export const AGENT_STATES = [
  "spawning",
  "working",
  "turn_ended",
  "background",
  "waiting_person",
  "waiting_permission",
  "waiting_external",
  "stalled",
  "lost",
  "released",
  "closed",
] as const;

/** The states an agent can start in when it is adopted: `working` unless the session
 * was already at rest (`turn_ended`) or stuck on a permission prompt. */
export const ADOPT_STARTS = ["working", "turn_ended", "waiting_permission"] as const;

/** What an agent adopted into a state that is not `working` says about itself. The
 * wake body is "<name> is <line>", so the line reads after "is". */
export const ADOPTION_LINES = {
  turn_ended: "at rest since adoption; read its screen",
  waiting_permission: "waiting on a permission prompt since adoption; read its screen",
} as const;
/** States nobody can act on again: the agent is no longer supervised. */
export const AGENT_FINAL_STATES: readonly string[] = ["released", "closed"];

/** States the daemon owns: their deadline is the one the event set, and passing it
 * means the daemon's own step did not happen in time. */
export const AGENT_DAEMON_STATES: readonly string[] = ["spawning"];

/** States the agent owns: it said when it will be back, so only its deadline wakes the
 * orchestrator. Every other non-working state wakes the orchestrator at once. */
export const AGENT_OWNED_STATES: readonly string[] = ["background", "waiting_external"];

/** What an agent can declare about the turn it is ending. */
export const DECLARATIONS = ["done", "need_orchestrator", "background"] as const;

/** The telegram outbox target that means "the chat in the config". */
export const TELEGRAM_DEFAULT_TARGET = "default";

export const WAKE_ME_REASON = "wake_me";

/** Bounds the scan for the ack-chain step a late timer lands on. */
export const MAX_CHAIN_STEPS = 10_000;

export const MS_PER_SECOND = 1000;
export const MS_PER_MINUTE = 60_000;

/** What the person's queue holds. `fyi` is born resolved and only feeds the Activity list. */
export const EVENT_KINDS = [
  "question",
  "permission",
  "plan_review",
  "go",
  "review",
  "manual_action",
  "general",
  "fyi",
] as const;

/** `answered` is the short stretch between the person's answer and its delivery.
 * `handed_back` is live but not waiting on the person: the person answered or asked, and the work is
 * with the agent (or the orchestrator) until it asks them again or resolves the event. */
export const EVENT_STATES = [
  "open",
  "snoozed",
  "stale",
  "answered",
  "handed_back",
  "resolved",
  "expired",
] as const;

/** An event of these kinds holds its agent in `waiting_person` until it is answered. A
 * `general` event is a note, and a `permission` event has its own wait. */
export const BLOCKING_EVENT_KINDS: readonly string[] = [
  "question",
  "go",
  "review",
  "manual_action",
  "plan_review",
];

export const EVENT_FINAL_STATES: readonly string[] = ["resolved", "expired"];

export const PRIORITIES = [1, 2, 3] as const;

/** Where a plan stands in plan review: `pending` waits for a decision on this version. */
export const PLAN_STATUSES = [
  "pending",
  "approved",
  "changes_requested",
  "rejected",
] as const;

export const EVENT_CREATORS = ["agent", "orchestrator", "hook", "plan_review"] as const;

/** The id of the person orch works for wherever it is stored: who answered, resolved or
 * asked, and the caller role. What the person is called is `person.name` in the config. */
export const PERSON_ID = "person";

/** The id the person was stored under before it was neutral. Old log lines and
 * projection rows still hold it; every reader maps it to `PERSON_ID`. */
export const LEGACY_PERSON_ID = "pavlo";

export const EVENT_ANSWERERS = [PERSON_ID, "orchestrator"] as const;

export const EVENT_RESOLVERS = [
  PERSON_ID,
  "orchestrator",
  "agent",
  "hook",
  "timer",
  "plan_review",
] as const;

/** How an answer reached the one who asked: returned by `event_wait`, typed into its
 * terminal, handed over as a Stop block reason, or returned by the permission hook. */
export const DELIVERY_VIAS = ["wait", "typed", "stop", "hook"] as const;

export const ASK_PARTIES = [PERSON_ID, "orchestrator", "agent"] as const;

/** The daily Telegram digest of open P3 events lists at most this many. */
export const MAX_DIGEST_ITEMS = 15;

export const MS_PER_HOUR = 3_600_000;

/** `heldBy` of an agent that waits on a queue event: no tool ends this wait, only the
 * answer (or the agent's own `event_resolve`), so the agent may keep working meanwhile. */
export const EVENT_HELD = "orch:event";

/** Where a message goes: `direct` is typed to its recipient agent, `relay` is an agent's
 * words for another agent that the orchestrator is asked to pass on, `orchestrator` is
 * for the orchestrator itself. Only `direct` has a delivery to make. */
export const MESSAGE_ROUTES = ["direct", "relay", "orchestrator"] as const;

/** A `message` is somebody's words; a `notice` is orch's own (a lock granted or taken
 * back). */
export const MESSAGE_KINDS = ["message", "notice"] as const;

/** The name orch signs its own notices with. */
export const ORCH_SENDER = "orch";

/** Stands for orch's own shell command in a notice's text. The reducer that writes the
 * notice is pure and cannot read the install record; the delivery swaps this for the
 * command by absolute path, so a session with no orch tools can run it in Bash. */
export const ORCH_COMMAND_TOKEN = "{orch}";
