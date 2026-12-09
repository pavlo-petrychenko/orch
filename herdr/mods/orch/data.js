// data.js: the fixed tables of the orch UI and pure helpers over orch's files.
// The data itself comes from <ORCH_HOME>/ui/board.json and ui/events/<id>.json (store.js);
// docs/ui-contract.md in the orch repo is the contract. Nothing here reads or writes.

export const C = { teal: "#22a99a", orange: "#e3814f", blue: "#5b8def", purple: "#8b7cf6", green: "#3fae6a", pink: "#d9649a", red: "#e5534b", yellow: "#d4a72c", grey: "#7d838c" };

// Orchestrator colours: picked from its id, so one keeps its colour across restarts.
const PALETTE = [C.teal, C.blue, C.purple, C.orange, C.pink, C.green, C.yellow];
export function colorOf(id) {
  let h = 2166136261;
  for (const ch of String(id)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return PALETTE[((h ^ (h >>> 13)) >>> 0) % PALETTE.length];
}

// Kinds: an icon (icons/<icon>.svg) in a tile of the kind's colour, and the answers the kind takes.
// An action's `verb` and `args` are what `orch ui <verb> <event> <args...>` gets.
// `comment: true` asks for words first; they go after the args.
export const KIND = {
  question: { label: "Question", icon: "question", color: C.blue },
  permission: {
    label: "Permission", icon: "shield", color: C.yellow,
    actions: [
      { key: "allow", label: "Allow once", detail: "The agent runs this tool call once, now.", rec: true, verb: "allow", args: [] },
      { key: "always", label: "Allow always", detail: "Claude Code remembers the permission it offered for this call.", verb: "allow", args: ["--always"] },
      { key: "deny", label: "Deny", detail: "The agent does not run it and finds another way.", tone: "red", verb: "deny", args: [] },
    ],
  },
  // Plans are reviewed in agent-plan-review, never here: the only action opens the plan there.
  plan_review: {
    label: "Plan review", icon: "plan", color: C.teal,
    actions: [{ key: "open", label: "Open in plan review", detail: "Shows the plan in place of the chat, in the plan-review mod. You approve or comment there.", rec: true, icon: "plan", open: true }],
  },
  go: { label: "Go", icon: "rocket", color: C.green },
  review: {
    label: "Review", icon: "review", color: C.pink,
    actions: [
      { key: "approve", label: "Looks good", detail: "The orchestrator marks the work done and moves on.", rec: true, icon: "thumbs-up", verb: "answer", args: ["approve"] },
      { key: "changes", label: "Request changes", detail: "Write what to change; the agent fixes it.", comment: true, verb: "answer", args: ["changes"] },
    ],
  },
  manual_action: {
    label: "Manual action", icon: "hand", color: C.orange,
    actions: [
      { key: "done", label: "Done", detail: "You did it. The agent goes on right away.", rec: true, icon: "check", verb: "answer", args: ["done"] },
      { key: "cannot", label: "Can't do it", short: "Can't", detail: "Say why; the orchestrator finds another way.", comment: true, verb: "answer", args: ["cannot"] },
    ],
  },
  general: {
    label: "Message", icon: "chat", color: C.grey,
    actions: [{ key: "ok", label: "Got it", detail: "The item closes.", rec: true, verb: "answer", args: ["ok"] }],
  },
  fyi: { label: "FYI", icon: "info", color: C.grey },
};

export const kindOf = (kind) => KIND[kind] ?? KIND.general;

export const PRIO = {
  1: { label: "P1", name: "Now", why: "blocks other work", color: C.red },
  2: { label: "P2", name: "Today", why: "blocks its lane", color: C.orange },
  3: { label: "P3", name: "When you can", why: "nothing waits on it yet", color: C.grey },
};

// Activity: an icon per kind of event that ended.
export const ACTIVITY_ICON = { fyi: "info", go: "rocket", review: "review", permission: "shield", question: "question", plan_review: "plan", manual_action: "hand", general: "chat" };

// The agent state machine (orch's journal), as the UI draws it.
//   look: working | blocked (needs you now) | waiting (waits on you or on something) | done | lost
export const AGENT = {
  spawning: { look: "working", word: "starting" },
  working: { look: "working", word: "working" },
  background: { look: "working", word: "background work" },
  turn_ended: { look: "waiting", word: "turn ended" },
  waiting_person: { look: "blocked", word: "waits on you" },
  waiting_permission: { look: "blocked", word: "asks permission" },
  waiting_external: { look: "waiting", word: "waits on something" },
  stalled: { look: "lost", word: "stalled" },
  lost: { look: "lost", word: "lost" },
  released: { look: "done", word: "released" },
  closed: { look: "done", word: "closed" },
};
export const agentLook = (state) => AGENT[state] ?? { look: "waiting", word: state };

// Most urgent first: priority, then the oldest; a stale event last in its priority.
export const byPrio = (list) => [...list].sort((a, b) => a.priority - b.priority || (a.state === "stale") - (b.state === "stale") || a.createdAt - b.createdAt);

// The live queue that waits on the person: every entry but the snoozed and the answered ones (those wait on the agent).
export const waiting = (queue) => queue.filter((e) => e.state === "open" || e.state === "stale");

// The person orch works for, as board.json names them (docs/ui-contract.md): `id` marks their lines in an
// Ask thread, `name` is the configured name or null while the config names no one. A board from an orch
// that wrote no person reads as the neutral id with no name.
export const personOf = (board) => board?.person ?? { id: "person", name: null };
export const isPerson = (board, party) => party === personOf(board).id;
// The person's avatar: the first letter of their name, or "you" while they have none.
export function personAvatar(board) {
  const name = personOf(board).name?.trim();
  return name ? name[0].toUpperCase() : "you";
}
// The header chip of an orchestrator that raised an event itself: it asks the person directly.
export const TAGGED_LABEL = "tagged you";

// The buttons of an event: its options block (each answers with its key), else its kind's actions.
export function actionsOf(ev) {
  const opts = (ev?.blocks ?? []).find((b) => b.type === "options");
  if (opts) return opts.items.map((o) => ({ ...o, verb: "answer", args: [o.key] }));
  return kindOf(ev?.kind).actions ?? [];
}
export const imagesOf = (ev) => (ev?.blocks ?? []).filter((b) => b.type === "image");

// "now", "5m", "1h 10m", "3d".
export function ago(ms, now = Date.now()) {
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 45) return "now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return m % 60 ? `${h}h ${m % 60}m` : `${h}h`;
  return `${Math.floor(h / 24)}d`;
}

// "in 4m", "in 2h": what is left until a time.
export function until(ms, now = Date.now()) {
  const left = ago(now - (ms - now), now);
  return left === "now" ? "any moment" : `in ${left}`;
}

// A title as an orchestrator's name: lower-case words joined by "-", as `orch new` wants it.
export const slugify = (title) => String(title).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

const NAME_IDEAS = ["atlas", "beacon", "cedar", "delta", "ember", "falcon", "grove", "harbor", "iris", "juniper", "kestrel", "lumen", "meadow", "nova", "onyx", "pebble"];
// A name nobody has: the first idea not taken, else the first with a number.
export function suggestName(taken) {
  const used = new Set(taken);
  const free = NAME_IDEAS.find((n) => !used.has(n));
  if (free) return free;
  for (let i = 2; ; i++) { const n = `${NAME_IDEAS[0]}-${i}`; if (!used.has(n)) return n; }
}
