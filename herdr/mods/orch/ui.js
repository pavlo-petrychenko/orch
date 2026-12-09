// ui.js: what the mod shows (shared view state), how it moves between views, the actions as buttons
// call them, and the drawing helpers every role uses.
//
// The main area is the layout stack `main-stack`:
//   main     the orchestrator's or an agent's live terminal ({tab: "active"} of the shown space; keepTerminal below
//            keeps that tab the selection's, whatever else moves Herdr's shown space)
//   inbox    Waiting on me, every orchestrator's queue
//   context  the full context of one event
//   plan     the plan-review mod (it shows the plan of the focused terminal), with our plan head above it
// The names `main-stack`, `main` and `plan` are the ones plan-review's own back button selects.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { shared, setShared, run, terminals, panes, spaces, agents as herdrAgents, openOverlay, closeOverlay, notify, checking } from "herdr";
import { store, act } from "./store.js";
import { C, PRIO, KIND, kindOf, byPrio, waiting, imagesOf, colorOf, agentLook } from "./data.js";

export { div, svg, h_flex, v_flex };

const K = "orch.";
const PANEL_W = 384;
const RAIL_W = 272;
export const S = (k, d) => shared(K + k) ?? d;
export const set = (k, v) => setShared(K + k, v);
// Everything the view remembers between frames and copies. Reset clears them.
const VIEW_KEYS = ["sel", "agent", "open", "full", "zoom", "comment", "tab", "plan", "planFrom", "opened", "ticks", "wantOrch", "handBack"];

// Overlays this mod opened, so a navigation can close them first.
export const OPEN = { triage: null, new: null, close: null, all: new Set() };

// ---------------------------------------------------------------- the data, as views need it
export const board = () => store.board;
export const orchs = () => store.board?.orchestrators ?? [];
export const orchById = (id) => orchs().find((o) => o.id === id) ?? null;
// The choices for a new orchestrator's workspace, as the board lists them (the config's, then "other").
export const workspaces = () => store.board?.workspaces ?? [];
export const agents = () => store.board?.agents ?? [];
export const agentById = (id) => agents().find((a) => a.id === id) ?? null;
export const agentsOf = (orchId) => agents().filter((a) => a.orchestratorId === orchId);
// A queue entry with its full view (blocks, asks, permission) when the event file is read.
export const evOf = (id) => {
  const entry = store.board?.queue.find((e) => e.id === id) ?? store.board?.activity.find((e) => e.id === id);
  if (!entry) return null;
  return { ...entry, ...(store.events.get(id) ?? { blocks: [], asks: [] }), orchestratorId: entry.orchestratorId, agentId: entry.agentId ?? null };
};
export const live = () => byPrio(waiting(store.board?.queue ?? [])).map((e) => evOf(e.id));
export const liveOf = (orchId) => live().filter((e) => e.orchestratorId === orchId);
export const snoozedCount = (orchId) => (store.board?.queue ?? []).filter((e) => e.state === "snoozed" && (!orchId || e.orchestratorId === orchId)).length;
export const highCount = (list) => list.filter((e) => e.priority === 1).length;
// Handed back: live, but with its agent or orchestrator until it is asked again. Not counted as waiting.
export const handedBackOf = (orchId) => byPrio((store.board?.queue ?? []).filter((e) => e.state === "handed_back" && (!orchId || e.orchestratorId === orchId))).map((e) => evOf(e.id));
export const isHandedBack = (ev) => ev?.state === "handed_back";
export const feed = (orchId) => (store.board?.activity ?? []).filter((e) => !orchId || e.orchestratorId === orchId);
export const isStale = (ev) => ev?.state === "stale";

// The orchestrator a view is about: the selected one, else the first.
export const selOrch = () => {
  const sel = S("sel", null);
  if (sel === "inbox") return null;
  return orchById(sel) ?? orchs()[0] ?? null;
};
export const inInbox = () => S("sel", null) === "inbox";

// How an orchestrator looks: did not start (orch could not start it), needs you (a P1 waits), working, waits on you, idle, or no signal yet.
export function orchLook(o) {
  if (o.status === "failed") return "failed";
  if (o.counts.p1 > 0) return "blocked";
  if (o.status === "working") return "working";
  if (o.counts.waiting > 0) return "waiting";
  return o.status === "idle" ? "idle" : "unknown";
}

// Sizes for images: the window's viewport (null during `herdr-app check`), and the main area's width.
function viewport() {
  try { const v = globalThis.window?.viewport_size?.(); if (v?.width) return v; } catch { /* no window */ }
  return { width: 1512, height: 849 };
}
export const mainArea = () => {
  const v = viewport();
  const side = !inInbox() && S("zoom", null) == null ? PANEL_W + 8 : 0;
  return { w: v.width - RAIL_W - side - 16, h: v.height - 50 - 8 - 16 };
};
export const contentWidth = () => Math.min(900, mainArea().w - 64);

// ---------------------------------------------------------------- navigation
// Where a terminal lives in Herdr: its space and tab. agents() knows every Claude session; a terminal
// with no agent status yet is found by the labels orch sets on agents it spawns.
export function whereIs(terminalId) {
  if (!terminalId) return null;
  const a = herdrAgents().find((x) => x.address === terminalId);
  if (a) return { space: a.space, tab: a.tab };
  // Any terminal in a pane has a tab, and the tab has a space: no agent report or label needed.
  const pane = panes().find((x) => x.terminal === terminalId);
  const home = pane ? spaces().find((s) => s.tabs.some((tab) => tab.id === pane.tab)) : null;
  if (home) return { space: home.id, tab: pane.tab };
  const t = terminals().find((x) => x.address === terminalId);
  if (!t?.labels?.["herdr.space"]) return null;
  return { space: t.labels["herdr.space"], tab: t.labels["herdr.tab"] ?? null };
}

// Where a terminal is shown: Herdr's place for it, else the space orch made for it (Herdr may not know the
// terminal yet).
const placeOf = (terminalId, space) => whereIs(terminalId) ?? (space ? { space, tab: null } : null);

// Shows a terminal in the main area: its space and tab selected, its block focused (so plan-review
// picks this terminal's plan). False when there is nothing to show.
function showTerminal(terminalId, space = null) {
  const at = placeOf(terminalId, space);
  if (!at?.space) return false;
  run("space.select", { id: at.space });
  if (at.tab) run("tab.select", { id: at.tab });
  if (terminalId) run("pane.focus", { terminal: terminalId });
  return true;
}

const mainShows = (child) => {
  if (child !== "plan") { set("plan", null); set("planFrom", null); }
  run("layout.select", { stack: "main-stack", child });
  if (child === "main") run("layout.show", { id: "terminal" });
};

const clearItem = () => { set("open", null); set("full", null); set("zoom", null); set("comment", null); };

export function showInbox() {
  set("sel", "inbox"); set("agent", null); clearItem();
  mainShows("inbox");
  run("layout.hide", { id: "side" });
}

// The main area for a selection: the terminal of `target` (an orchestrator or an agent), the head above an
// agent's session, the panel on the right. A terminal Herdr cannot place must not leave the previous one in its
// seat: the block is hidden and the head says why it is empty. True when the terminal was placed.
function showMain(target, isAgent) {
  const shown = showTerminal(target.terminalId, target.spaceId);
  mainShows("main");
  if (!shown) run("layout.hide", { id: "terminal" });
  run(isAgent || !shown ? "layout.show" : "layout.hide", { id: "agenthead" });
  run("layout.show", { id: "side" });
  return shown;
}

// An orchestrator: its terminal in the main area, its panel on the right.
export function showOrch(id) {
  const o = orchById(id);
  if (!o) return;
  set("sel", id); set("agent", null); clearItem();
  showMain(o, false);
}

// An agent: its live session in place of the chat; the head above it leads back.
export function openAgent(agentId) {
  closeAll();
  const a = agentById(agentId);
  if (!a) return;
  if (S("sel", null) !== a.orchestratorId) set("sel", a.orchestratorId);
  clearItem();
  set("agent", agentId);
  set("tab", "agents");
  if (!showMain(a, true)) notify({ title: `${a.name} has no live terminal`, body: "orch shows its state; its session is not in Herdr now.", level: "warning", timeout: 3000 });
}

// What the main area must show for the selection: the agent's session, else the orchestrator's chat. Null when the
// area holds something else (Waiting on me, a full event, a plan) or nothing is selected.
function selectedTarget() {
  if (inInbox() || S("full", null) != null || S("plan", null) != null) return null;
  const a = agentById(S("agent", null));
  if (a) return { target: a, isAgent: true };
  const o = selOrch();
  return o ? { target: o, isAgent: false } : null;
}

const shownNow = () => {
  const space = spaces().find((x) => x.active);
  return space ? { space: space.id, tab: space.tabs.find((t) => t.active)?.id ?? null } : null;
};

const KEEP_MS = 1500;
// A fix that did not take is tried again no sooner than this, so a space Herdr will not select cannot make a
// storm of commands and toasts.
const RETRY_MS = 10_000;
let tried = { key: null, at: 0 };
let keeper = 0;

// The main area is Herdr's shown tab, and more than a click moves that: another layout, a key, a script, an
// agent. The selection is only ever applied by a click, so on entering the layout (the key, the palette, the
// "My layout" button) the header named one terminal and the area showed whatever Herdr showed last. While the orch
// layout is up the selection decides: when the shown tab is not the selected terminal's, it is selected again.
// A dialog of ours that is open is left alone.
export function keepTerminal() {
  if (shared("layout") !== "orch" || OPEN.all.size > 0) return;
  followWanted();
  const pick = selectedTarget();
  const at = pick ? placeOf(pick.target.terminalId, pick.target.spaceId) : null;
  const now = shownNow();
  if (!at || !now || (at.space === now.space && (!at.tab || at.tab === now.tab))) { tried = { key: null, at: 0 }; return; }
  const key = `${pick.target.terminalId}>${now.space}/${now.tab}`;
  if (tried.key === key && Date.now() - tried.at < RETRY_MS) return;
  tried = { key, at: Date.now() };
  showMain(pick.target, pick.isAgent);
}

// The rail copy runs it, once soon after the layout is up and then on a timer. A copy from before a reload or an
// earlier visit sees a newer number and stops.
export function startKeeper(cx) {
  if (checking()) return;
  const mine = ++keeper;
  const tick = () => { if (mine === keeper) keepTerminal(); };
  cx.timer.after(300, tick);
  cx.timer.every(KEEP_MS, tick);
}

export const backToChat = () => { const o = selOrch(); if (o) showOrch(o.id); };

// Level 1, a card click: in Waiting on me it expands in place, in an orchestrator's panel too.
export function openItem(id) {
  const ev = evOf(id);
  if (!ev) return;
  if (!inInbox() && S("sel", null) !== ev.orchestratorId) showOrch(ev.orchestratorId);
  if (!inInbox()) set("tab", "waiting");
  set("open", S("open", null) === id ? null : id);
}

// Level 2, "Full context": the whole event in the main area.
export function openFull(id) {
  if (!evOf(id)) return;
  closeAll();
  closeZoom();
  if (S("comment", null)?.id !== id) set("comment", null);
  set("full", id); set("agent", null);
  run("layout.hide", { id: "agenthead" });
  if (!inInbox()) { set("open", null); set("tab", "waiting"); }
  mainShows("context");
}

export function closeFull() {
  closeZoom();
  set("full", null); set("comment", null);
  if (inInbox()) mainShows("inbox");
  else backToChat();
}

export const closeItem = () => set("open", null);

export function openZoom(id, n) {
  const ev = evOf(id);
  if (!ev || !imagesOf(ev)[n]) return;
  if (S("full", null) !== id) openFull(id);
  set("zoom", n);
  run("layout.hide", { id: "side" });
}
export function closeZoom() {
  if (S("zoom", null) == null) return;
  set("zoom", null);
  if (!inInbox()) run("layout.show", { id: "side" });
}

export function openComment(ev, action) {
  if (S("full", null) !== ev.id) openFull(ev.id);
  closeZoom();
  set("comment", { id: ev.id, key: action.key, label: action.label });
}
export const closeComment = () => set("comment", null);

// A plan opens in the plan-review mod, in the main area: the agent's terminal is selected and focused
// (the mod shows the plan of the focused terminal), then the `plan` child. Opening answers nothing:
// the event stays until the person decides in plan review. from "triage" puts Back to triage on the head.
export function openPlan(ev, from = null) {
  closeAll();
  const a = ev.agentId ? agentById(ev.agentId) : null;
  const o = orchById(ev.orchestratorId);
  const terminal = a?.terminalId || o?.terminalId;
  if (S("sel", null) !== ev.orchestratorId && o) { set("sel", o.id); run("layout.show", { id: "side" }); }
  clearItem(); set("agent", null);
  if (!showTerminal(terminal)) notify({ title: "No live terminal for this plan", body: "plan-review shows the plan of the focused terminal.", level: "warning", timeout: 3000 });
  set("opened", { ...S("opened", {}), [ev.id]: true });
  run("layout.hide", { id: "agenthead" });
  mainShows("plan");
  set("plan", ev.id); set("planFrom", from);
}

export function backToTriage(id) {
  const ev = evOf(id);
  if (ev) showOrch(ev.orchestratorId);
  openTriage("all", id);
}

// ---------------------------------------------------------------- actions (all through `orch ui`)
// An answer button: the plan opens, an answer that needs words opens the comment box, else orch runs it.
export function doAction(ev, action, words = null) {
  if (action.open) return openPlan(ev);
  if (action.comment && !words) return openComment(ev, action);
  set("comment", null);
  return act(`${ev.id}:${action.key}`, action.verb, [ev.id, ...action.args, ...(words ? [words] : [])]);
}
export const snooze = (ev) => act(`${ev.id}:snooze`, "snooze", [ev.id, "1h"]);
export const keep = (ev) => act(`${ev.id}:keep`, "keep", [ev.id]);
export const removeNow = (ev) => act(`${ev.id}:remove`, "resolve", [ev.id, "removed by the user"]);
// handBack: the question is work first, so the item leaves Waiting on me until it is asked again.
export const ask = (ev, text, handBack = false) => (text ? act(`${ev.id}:ask`, "ask", [ev.id, ...(handBack ? ["--hand-back"] : []), text]) : null);
// Your own words as the answer, never read as an option. keepOpen: they are work for the agent, so the
// item is handed back to it instead of closed. A permission takes words only as a reason to deny.
export const answerFree = (ev, text, keepOpen = false) => (text ? act(`${ev.id}:${keepOpen ? "freekeep" : "free"}`, "answer", [ev.id, "--text", ...(keepOpen ? ["--keep-open"] : []), text]) : null);
export const denyWith = (ev, reason) => (reason ? act(`${ev.id}:deny`, "deny", [ev.id, reason]) : null);

// What the New orchestrator dialog offers. Opus is orch's configured default, so it sends no --model;
// only a pick that differs from the config is an override.
export const MODELS = [
  { id: "opus", label: "Opus (high effort)", detail: "The configured default.", override: null },
  { id: "fable", label: "Fable", detail: "Overrides the configured model.", override: "fable" },
];

// `workspace` is a board workspace id (or a folder); orch finds the repos in it. `model` is an
// override for `--model` ("fable"), or null to leave the choice to the config.
export async function createOrch(name, workspace, model = null) {
  const args = [name, "--workspace", workspace, ...(model ? ["--model", model] : [])];
  const out = await act(`new:${name}`, "new-orchestrator", args);
  if (out?.ok) {
    const id = out.value?.orchestratorId;
    set("wantOrch", id ?? null);
    if (id && orchById(id)) showOrch(id);
  }
  return out;
}

// After a create, the new orchestrator is selected as soon as the board has it.
// On a first start nothing is selected: the first orchestrator is, so the header and the terminal agree.
// keepTerminal runs it, never a render: a render must not move Herdr.
function followWanted() {
  const want = S("wantOrch", null);
  if (want && orchById(want)) { set("wantOrch", null); showOrch(want); return; }
  if (S("sel", null) === null && orchs().length > 0) showOrch(orchs()[0].id);
}

// ---------------------------------------------------------------- the layout toggle
// From any layout to `orch`, and back to the layout shown before. Only a mod can read which layout
// is shown (shared("layout")), so the installed key and `orch ui toggle` both open this mod to do it.
export function toggleLayout() {
  const shown = shared("layout");
  if (shown === "orch") {
    const back = S("prevLayout", null);
    run("layout.switch", back && back !== "orch" ? { name: back } : {});
  } else {
    set("prevLayout", shown ?? null);
    run("layout.switch", { name: "orch" });
  }
}
export const prevLayout = () => S("prevLayout", null);

// ---------------------------------------------------------------- overlays
export function openTriage(scope = "all", at = null) {
  if (OPEN.triage) { closeOverlay(OPEN.triage); OPEN.triage = null; return; }
  OPEN.triage = openOverlay({ kind: "dialog", mod: "orch", props: { role: "triage", scope, at }, width: 1180, height: 770 });
}

export function openNew() {
  if (OPEN.new) closeOverlay(OPEN.new);
  OPEN.new = openOverlay({ kind: "dialog", mod: "orch", props: { role: "new" }, width: 560, height: 424 });
}

// Close an orchestrator for good: the dialog asks what happens to its agents; orch does the rest.
export function openClose(orchestratorId) {
  if (!orchById(orchestratorId)) return;
  if (OPEN.close) closeOverlay(OPEN.close);
  OPEN.close = openOverlay({ kind: "dialog", mod: "orch", props: { role: "close", orchestratorId }, width: 560, height: 330 });
}

// `agents` is release (their sessions stay) or close (orch ends them). When it worked the board no longer lists
// the orchestrator, and Herdr is left showing its dead space: move to the next orchestrator, or Waiting on me.
export async function closeOrch(id, agents) {
  const o = orchById(id);
  if (!o) return null;
  const out = await act(`close:${id}`, "close-orchestrator", [o.name, "--agents", agents]);
  if (!out?.ok) return out;
  const notes = out.value?.notes ?? [];
  if (notes.length) notify({ title: `Closed ${o.name}`, body: notes.join("\n"), level: "info", timeout: 6000 });
  if (S("sel", null) === id) {
    set("sel", null); set("agent", null); clearItem();
    const next = orchs()[0];
    if (next) showOrch(next.id); else showInbox();
  }
  return out;
}

export function closeAll() {
  for (const k of ["triage", "new", "close"]) if (OPEN[k]) { closeOverlay(OPEN[k]); OPEN[k] = null; }
  for (const id of OPEN.all) closeOverlay(id);
  OPEN.all.clear();
}

export function resetView() {
  for (const k of VIEW_KEYS) setShared(K + k, null);
}

// ---------------------------------------------------------------- drawing helpers
export const alpha = (c, a) => (/^#[0-9a-f]{6}$/i.test(c) ? c + Math.round(a * 255).toString(16).padStart(2, "0") : c);
export const red = (t) => t.blocked ?? C.red;
export const stop = (el) => el.on_mouse_down("left", (_e, cx) => cx.stop_propagation());

export const icon = (name, size, color) => svg(`mods/orch/icons/${name}.svg`).size(size).flex_none().text_color(color);

export function kindTile(ev, size = 30) {
  const k = kindOf(ev.kind);
  return h_flex().size(size).flex_none().rounded(Math.round(size * 0.28)).bg(alpha(k.color, 0.16)).items_center().justify_center()
    .child(icon(k.icon, Math.round(size * 0.54), k.color));
}

export function chip(t, text, color, o = {}) {
  return h_flex().flex_none().h(o.h ?? 19).px(o.px ?? 6).gap(4).items_center().rounded(o.r ?? 5)
    .bg(alpha(color, o.fill ?? 0.15)).text_color(color).text_size(o.size ?? 10.5).font_medium()
    .when(Boolean(o.icon), (el) => el.child(icon(o.icon, (o.size ?? 10.5) + 1, color)))
    .when(text != null && text !== "", (el) => el.child(text));
}

export const prioChip = (t, p, o = {}) => chip(t, `${PRIO[p].label} · ${PRIO[p].name}`, PRIO[p].color, o);
export const kindChip = (t, ev, o = {}) => chip(t, kindOf(ev.kind).label, kindOf(ev.kind).color, { icon: kindOf(ev.kind).icon, ...o });

// An orchestrator's letter in its colour.
export function badge(o, size = 22) {
  return h_flex().size(size).flex_none().rounded(Math.round(size * 0.27)).bg(colorOf(o?.id ?? "?")).items_center().justify_center()
    .text_size(size * 0.52).font_bold().text_color("#ffffff").child((o?.name ?? "?")[0].toUpperCase());
}

// A status icon by look: spinner working, red alert needs you, pause waits, check done, grey otherwise.
export function statusIcon(t, look, size = 14) {
  if (look === "working") return icon("spinner", size, t.working).spin(900);
  if (look === "blocked" || look === "failed") return icon("alert", size, red(t));
  if (look === "lost") return icon("alert", size, C.orange);
  if (look === "done" || look === "idle") return icon("check", size, C.green);
  if (look === "unknown") return icon("clock", size, t.dim);
  return icon("pause", size, C.orange);
}
export const statusWord = (look) => ({ working: "working", blocked: "needs you", done: "finished", idle: "idle", waiting: "waits on you", lost: "needs a look", failed: "did not start", unknown: "no signal yet" }[look] ?? look);
export const statusColor = (t, look) => ({ working: t.working, blocked: red(t), failed: red(t), done: C.green, idle: C.green, waiting: C.orange, lost: C.orange, unknown: t.dim }[look] ?? t.muted);
export const agentStatus = (a) => {
  const { look, word } = agentLook(a.state);
  return { look: look === "blocked" && a.waiting === 0 ? "waiting" : look, word };
};

export function countPill(t, n, hot, o = {}) {
  return h_flex().flex_none().h(o.h ?? 19).min_w(o.h ?? 19).px(6).rounded(10).items_center().justify_center()
    .bg(hot ? red(t) : alpha(t.muted, 0.22)).text_size(o.size ?? 11).font_bold().text_color(hot ? "#ffffff" : t.muted).child(String(n));
}

// A button. kind: "solid" | "outline" | "ghost" (default). o.pending: a spinner in place of the icon, no clicks.
export function button(t, id, text, onClick, o = {}) {
  const solid = o.kind === "solid";
  const c = o.color ?? t.accent;
  const fg = solid ? (o.fg ?? "#ffffff") : o.kind === "outline" ? (o.fg ?? t.foreground) : (o.fg ?? t.muted);
  const busy = Boolean(o.pending);
  const off = busy || Boolean(o.disabled);
  return stop(h_flex().id(id).flex_none().h(o.h ?? 26).px(o.px ?? 10).gap(6).items_center().justify_center().rounded(o.r ?? 7)
    .when(!off, (el) => el.cursor_pointer())
    .when(busy, (el) => el.opacity(0.7))
    .when(Boolean(o.disabled), (el) => el.opacity(0.45))
    .when(solid, (el) => el.bg(c).when(!off, (e) => e.hover((s) => s.opacity(0.88))))
    .when(o.kind === "outline", (el) => el.border_1().border_color(o.border ?? t.border).bg(o.bg ?? "#00000000").hover((s) => s.bg(t.hover)))
    .when(!solid && o.kind !== "outline", (el) => el.hover((s) => s.bg(t.hover)))
    .text_color(fg).text_size(o.size ?? 12).font_medium()
    .on_click((e, cx) => { cx.stop_propagation(); if (!off) onClick(cx, e); })
    .when(busy, (el) => el.child(icon("spinner", (o.size ?? 12) + 2, fg).spin(900)))
    .when(!busy && Boolean(o.icon), (el) => el.child(icon(o.icon, (o.size ?? 12) + 2, fg)))
    .when(text != null && text !== "", (el) => el.child(text))
    .when(Boolean(o.hint), (el) => el.child(div().text_size(10.5).text_color(solid ? alpha("#ffffff", 0.7) : t.dim).child(o.hint))));
}

export const label = (t, text, color) => div().flex_none().text_size(10.5).font_semibold().text_color(color ?? t.dim).child(text.toUpperCase());

export { PRIO, KIND, C };
