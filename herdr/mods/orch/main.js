// The orch mod: the person's view of every orchestrator, its agents and what waits on them.
// The data is orch's: <ORCH_HOME>/ui/board.json and ui/events/<id>.json (store.js). Every answer runs
// `orch ui <verb>`; only navigation (spaces, tabs, the layout stack) stays inside Herdr.
//
// One mod, many roles (props.role), all reading the same state (store.js and ui.js):
//   brand      top of the rail (window drag area)
//   rail       "Waiting on me", the orchestrators, New orchestrator
//   header     breadcrumb, status, "tagged you", "N wait on you · K high", Triage, New orchestrator, Back to my layout
//   agenthead  over an agent's session: "Back to <orchestrator> chat"
//   planhead   over a plan (the plan-review mod): back, Back to triage, the plan's facts
//   inbox      Waiting on me: every waiting event under Now / Today / When you can, and Activity
//   context    the full context of one event, in the main area
//   panel      side panel: Waiting | Agents | Activity
//   new        New orchestrator dialog
//   close      Close <orchestrator>? dialog: what happens to its agents, then Close or Cancel
//   triage     Triage dialog (⌘E)
//   spacer     empty
//   (none)     opened by the toggle key or `orch ui toggle` (mod.open): switches the layout and closes

import { View } from "gpui-kit";
import { InputState, Input, ScrollHandle } from "gpui-base";
import { theme, props, nextCommand, checking, closeOverlay } from "herdr";
import { imagesOf, actionsOf, ACTIVITY_ICON, ago, colorOf, slugify, suggestName, TAGGED_LABEL } from "./data.js";
import { store, startLoop, touch } from "./store.js";
import {
  div, h_flex, v_flex, alpha, red, stop, icon, badge, statusIcon, statusWord, statusColor, countPill, chip, button, label,
  S, set, OPEN, orchs, workspaces, orchById, agentById, agentsOf, live, liveOf, handedBackOf, highCount, feed, selOrch, inInbox, orchLook, agentStatus, evOf, PRIO, C,
  showInbox, showOrch, openAgent, backToChat, openItem, openFull, closeFull, closeItem,
  openTriage, openNew, openClose, closeOrch, closeAll, createOrch, MODELS, startKeeper, resetView, doAction, ask, keep, snooze,
  openZoom, closeZoom, mainArea, backToTriage, toggleLayout, prevLayout,
} from "./ui.js";
import { card, fullParts, askBox, askComposer, zoomView, planFacts } from "./queue.js";
import { Triage } from "./triage.js";

const ROLES_WITH_ASK = ["context", "triage"];
// Views that show an item's own-answer field: a card opened in place, the full context, Triage.
const ROLES_WITH_FREE = ["inbox", "panel", "context", "triage"];

export default class Orch extends View {
  init(_props, cx) {
    const p = props() ?? {};
    this.role = p.role ?? "toggle";
    if (this.role === "toggle") {
      // Opened by the key or the palette: switch, then close. During `herdr-app check` it does nothing.
      if (!checking()) { toggleLayout(); if (p.overlay != null) closeOverlay(p.overlay); }
      return;
    }
    this.inputFocused = false;
    if (["inbox", "context", "panel"].includes(this.role)) { this.scroll = ScrollHandle.new(); this.seenEnd = S("scrollEnd", 0); }
    if (ROLES_WITH_ASK.includes(this.role)) {
      this.askInput = InputState.new({ placeholder: "Ask a question (the item stays open)", value: "" });
      this.askInput.on("submit", (_e, cx) => this.askSend?.(cx));
      this.askInput.on("focus", () => { this.inputFocused = true; });
      this.askInput.on("blur", () => { this.inputFocused = false; });
    }
    if (ROLES_WITH_FREE.includes(this.role)) {
      // One input per place: an inbox card, the full view and the triage overlay can be drawn by the same
      // view at once, and each keeps its own words. GPUI state cannot be made during render, so all three are made here.
      this.freeInputs = {};
      this.freeSends = {};
      for (const slot of ["card", "full", "triage"]) {
        const input = InputState.new({ placeholder: "Type your own answer…", value: "" });
        input.on("submit", () => this.freeSends[slot]?.());
        input.on("focus", () => { this.inputFocused = true; });
        input.on("blur", () => { this.inputFocused = false; });
        this.freeInputs[slot] = input;
      }
      // A test fill or send from before this copy opened is not for it.
      this.seenFreeFill = S("freeFill", null)?.ts;
      this.seenFreeGo = S("freeGo", null)?.ts;
    }
    if (this.role === "context") {
      this.commentInput = InputState.new({ placeholder: "What should change? The agent gets your words.", value: "" });
      this.commentInput.on("submit", (_e, cx) => this.commentSend?.(cx));
      this.seenFill = S("cmtFill", null)?.ts;
    }
    if ((this.role === "triage" || this.role === "new" || this.role === "close") && p.overlay != null) OPEN.all.add(p.overlay);
    if (this.role === "triage") {
      this.triage = new Triage(this, p.scope, p.at ?? null);
      this.handle = cx.focus_handle();
      this.handle.focus();
    }
    if (this.role === "new") {
      // The title is the only text field; its suggestion is a free name, so Enter alone creates.
      this.name = InputState.new({ placeholder: "Growth experiments", value: suggestName(orchs().map((o) => o.name)) });
      this.name.on("change", (_e, cx) => cx.notify());
      this.name.on("submit", (_e, cx) => this.createFromDialog(cx));
      this.name.focus();
      this.seenGo = S("newGo", 0);
      this.seenTitle = S("newTitle", null)?.ts;
      this.name.set_selected_range({ start: 0, end: this.name.value().length });
    }
    if (this.role === "close") {
      // What happens to the agents: release keeps their sessions (the default), close ends them.
      this.agents = "release";
      this.seenMode = S("closeMode", null)?.ts;
      this.seenGo = S("closeGo", 0);
    }
    // The rail copy owns the watch loop and the test hooks.
    if (this.role === "rail") {
      startLoop(cx);
      startKeeper(cx);
      if (!checking()) cx.spawn(async (acx) => { for (;;) { this.command(String(await nextCommand())); acx.notify(); } });
    }
  }

  // Test hooks: `herdr-app do orch.<cmd>`. They call the same functions as the clicks.
  command(c) {
    const arg = c.slice(c.indexOf("-") + 1);
    const ev = () => evOf(arg);
    const first = (e) => actionsOf(e).find((x) => x.rec) ?? actionsOf(e)[0];
    if (c === "toggle") toggleLayout();
    else if (c === "triage") { if (OPEN.triage) closeOverlay(OPEN.triage); OPEN.triage = null; openTriage(); }
    else if (c === "inbox") showInbox();
    else if (c === "new") openNew();
    else if (c === "close") closeItem();
    else if (c === "closefull") closeFull();
    else if (c === "back") backToChat();
    else if (c === "plan-triage") { if (S("plan", null)) backToTriage(S("plan", null)); }
    else if (c === "reset") resetView();
    else if (c === "closeall") closeAll();
    else if (c === "end") set("scrollEnd", Date.now());
    else if (c.startsWith("tri-")) { const q = S("triCmd", null); set("triCmd", [...(Array.isArray(q) ? q : []), { cmd: arg, ts: Date.now() }].slice(-20)); }
    else if (c.startsWith("create-")) { const [name, ...ws] = arg.split(":"); closeAll(); createOrch(name, ws.join(":")); }
    else if (c.startsWith("o-")) showOrch(arg);
    else if (c.startsWith("i-")) openItem(arg);
    else if (c.startsWith("full-")) openFull(arg);
    else if (c.startsWith("t-")) set("tab", arg);
    else if (c.startsWith("a-")) openAgent(arg);
    else if (c.startsWith("ans-")) { const e = ev(); if (e && first(e)) doAction(e, first(e)); }
    else if (c.startsWith("act-")) { const i = arg.lastIndexOf("-"); const e = evOf(arg.slice(0, i)); const op = e && actionsOf(e).find((x) => x.key === arg.slice(i + 1)); if (op) doAction(e, op); }
    else if (c.startsWith("zoom-")) { const i = arg.lastIndexOf("-"); openZoom(arg.slice(0, i), Number(arg.slice(i + 1))); }
    else if (c === "unzoom") closeZoom();
    else if (c.startsWith("cmt-")) set("cmtFill", { text: arg, ts: Date.now() });
    else if (c === "cmtsend") set("cmtGo", Date.now());
    else if (c.startsWith("ws-")) set("newWs", arg);
    else if (c.startsWith("model-")) set("newModel", arg);
    else if (c.startsWith("newtitle-")) set("newTitle", { text: arg, ts: Date.now() });
    else if (c === "newgo") set("newGo", Date.now());
    else if (c.startsWith("xo-")) openClose(arg);
    else if (c.startsWith("xmode-")) set("closeMode", { mode: arg, ts: Date.now() });
    else if (c === "xgo") set("closeGo", Date.now());
    else if (c.startsWith("ask-")) { const e = ev(); if (e) ask(e, "What happens if I wait until tomorrow?"); }
    else if (c.startsWith("askhb-")) { const e = ev(); if (e) ask(e, "Investigate what we can do first.", true); }
    else if (c === "hb") set("handBack", !S("handBack", false));
    // ffill-<event>:<text>, fgo-<event>, fkeep-<event>: type into and send one item's own-answer input.
    else if (c.startsWith("ffill-")) { const at = arg.indexOf(":"); set("freeFill", { id: arg.slice(0, at), text: arg.slice(at + 1), ts: Date.now() }); }
    else if (c.startsWith("fgo-") || c.startsWith("fkeep-")) set("freeGo", { id: arg, keep: c.startsWith("fkeep-"), ts: Date.now() });
    else if (c.startsWith("keep-")) { const e = ev(); if (e) keep(e); }
    else if (c.startsWith("snooze-")) { const e = ev(); if (e) snooze(e); }
  }

  async close() {
    OPEN.all.delete(props()?.overlay);
    if (this.role === "triage") OPEN.triage = null;
    if (this.role === "new") OPEN.new = null;
    if (this.role === "close") OPEN.close = null;
  }

  // ======================================================== rail
  brand(t) {
    return h_flex().id("brand").size_full().pl(84).pr(12).items_center().gap(8).bg(t.chrome)
      .child(v_flex()
        .child(div().text_size(13).font_semibold().text_color(t.foreground).child("orch"))
        .child(div().text_size(10.5).text_color(t.dim).child(`${orchs().length} orchestrator${orchs().length === 1 ? "" : "s"}`)));
  }

  waitingCard(t) {
    const all = live();
    const hi = highCount(all);
    const on = inInbox();
    return stop(v_flex().id("rail-inbox").flex_none().mx(10).px(11).py(10).gap(6).rounded(10).cursor_pointer()
      .bg(alpha(red(t), on ? 0.2 : 0.11)).border_1().border_color(alpha(red(t), on ? 0.7 : 0.4))
      .hover((s) => s.bg(alpha(red(t), 0.2)))
      .on_click((_e, cx) => { cx.stop_propagation(); showInbox(); })
      .child(h_flex().gap(10).items_center()
        .child(h_flex().size(28).flex_none().rounded(8).bg(red(t)).items_center().justify_center().child(icon("inbox", 16, "#ffffff")))
        .child(v_flex().flex_1().min_w(0)
          .child(div().text_size(13.5).font_semibold().text_color(t.foreground).child("Waiting on me"))
          .child(div().text_size(11).text_color(hi ? red(t) : t.dim).font_medium().child(all.length ? `${hi} high · ${all.length - hi} more` : "nothing waits")))
        .child(countPill(t, all.length, all.length > 0, { h: 22, size: 12 })))
      .child(button(t, "rail-triage", "Triage", () => openTriage(), { kind: "solid", color: red(t), h: 24, size: 11.5, icon: "zap", hint: "⌘E" }).w_full()));
  }

  orchRow(t, o) {
    const on = !inInbox() && selOrch()?.id === o.id;
    const its = liveOf(o.id);
    const hot = highCount(its) > 0;
    const look = orchLook(o);
    const n = o.counts.agents;
    const sub = n === 0 ? "no agents yet" : `${n} agent${n === 1 ? "" : "s"} · ${o.counts.agentsWorking} working · ${ago(o.lastAt) === "now" ? "active now" : `${ago(o.lastAt)} ago`}`;
    return stop(v_flex().id(`rail-${o.id}`).flex_none().mx(10).px(10).py(9).gap(4).rounded(10).cursor_pointer()
      .when(on, (el) => el.bg(t.selected).border_1().border_color(alpha(colorOf(o.id), 0.5)))
      .when(!on, (el) => el.border_1().border_color("#00000000").hover((s) => s.bg(t.hover)))
      .on_click((_e, cx) => { cx.stop_propagation(); showOrch(o.id); })
      .child(h_flex().gap(9).items_center()
        .child(badge(o, 24))
        .child(div().flex_1().min_w(0).truncate().text_size(13.5).font_semibold().text_color(t.foreground).child(o.name))
        .when(Boolean(o.model), (el) => el.child(div().id(`model-${o.id}`).flex_none().text_size(10.5).text_color(t.dim).child(o.model)))
        .child(div().id(`st-${o.id}`).flex_none().child(statusIcon(t, look, 13)).tooltip(statusWord(look)))
        .when(its.length > 0, (el) => el.child(countPill(t, its.length, hot))))
      .child(o.status === "failed"
        ? div().id(`err-${o.id}`).pl(33).text_size(11.5).line_height("16px").max_h(48).overflow_hidden().text_color(red(t)).child(`Did not start: ${o.error ?? "unknown error"}. orch tries again.`)
        : div().pl(33).text_size(11.5).line_height("16px").max_h(32).overflow_hidden().text_color(on ? t.foreground : t.muted).child(o.summary))
      .child(div().pl(33).text_size(10.5).text_color(t.dim).child(sub)));
  }

  problemBox(t) {
    return v_flex().flex_none().mx(10).mb(10).px(10).py(8).gap(4).rounded(8).border_1().border_color(alpha(C.orange, 0.5)).bg(alpha(C.orange, 0.08))
      .child(div().text_size(11).font_semibold().text_color(C.orange).child("orch"))
      .child(div().text_size(11).line_height("15px").text_color(t.muted).child(store.problem));
  }

  staleBox(t) {
    return h_flex().id("rail-stale").flex_none().mx(10).mb(10).px(10).py(8).gap(8).items_center().rounded(8).border_1().border_color(alpha(red(t), 0.6)).bg(alpha(red(t), 0.12))
      .child(icon("alert", 14, red(t)))
      .child(div().flex_1().min_w(0).text_size(11.5).line_height("15px").font_medium().text_color(red(t)).child(store.stale));
  }

  rail(t) {
    return v_flex().id("rail").size_full().bg(t.chrome).pt(4).gap(4)
      .child(this.waitingCard(t))
      .child(h_flex().px(20).pt(12).pb(4).child(label(t, "Orchestrators")))
      .child(v_flex().id("rail-list").flex_1().min_h(0).gap(3).overflow_y_scrollbar()
        .children(orchs().map((o) => this.orchRow(t, o)))
        .child(stop(h_flex().id("rail-new").flex_none().mx(10).mt(4).h(34).px(10).gap(8).items_center().rounded(8).cursor_pointer()
          .border_1().border_dashed().border_color(t.border).text_size(12.5).text_color(t.muted)
          .hover((s) => s.bg(t.hover).text_color(t.foreground))
          .on_click((_e, cx) => { cx.stop_propagation(); openNew(); })
          .child(icon("plus", 14, t.muted)).child(div().child("New orchestrator")))))
      .when(Boolean(store.problem), (el) => el.child(this.problemBox(t)))
      .when(Boolean(store.stale), (el) => el.child(this.staleBox(t)));
  }

  // ======================================================== header
  header(t) {
    const agent = S("agent", null);
    const all = live();
    const hi = highCount(all);
    const o = inInbox() ? null : selOrch();
    const crumb = (id, el, onClick) => stop(h_flex().id(id).flex_none().h(28).px(7).gap(6).items_center().rounded(7).cursor_pointer()
      .hover((s) => s.bg(t.hover)).on_click((_e, cx) => { cx.stop_propagation(); onClick(); }).child(el));
    const sep = () => div().flex_none().text_size(13).text_color(t.dim).child("/");
    let left = h_flex().flex_1().min_w(0).overflow_hidden().gap(4).items_center()
      .child(crumb("crumb-home", h_flex().gap(4).items_center().child(icon("arrow-left", 13, t.muted)).child(div().text_size(13).text_color(t.muted).child("Orchestrators")), () => showInbox()));
    if (!o) {
      left = left.child(sep()).child(h_flex().px(7).gap(8).items_center()
        .child(icon("inbox", 16, red(t))).child(div().text_size(14.5).font_semibold().text_color(t.foreground).child("Waiting on me")));
    } else {
      const a = agent ? agentById(agent) : null;
      const plan = S("plan", null) ? evOf(S("plan", null)) : null;
      left = left.child(sep()).child(crumb("crumb-orch", h_flex().gap(8).items_center().child(badge(o, 22))
        .child(div().text_size(14.5).font_semibold().text_color(a || plan ? t.muted : t.foreground).child(o.name)), () => showOrch(o.id)));
      if (a) left = left.child(sep()).child(h_flex().px(7).gap(7).items_center().child(icon("terminal", 14, t.muted)).child(div().text_size(14).font_semibold().text_color(t.foreground).child(a.name)));
      if (plan) left = left.child(sep()).child(h_flex().min_w(0).px(7).gap(7).items_center().child(icon("plan", 14, C.teal))
        .child(div().flex_none().text_size(14).text_color(t.muted).child("plan:"))
        .child(div().min_w(0).truncate().text_size(14).font_semibold().text_color(t.foreground).child(plan.title)));
      const look = plan ? null : a ? agentStatus(a).look : orchLook(o);
      if (look) left = left.child(h_flex().flex_none().pl(8).gap(6).items_center().child(statusIcon(t, look, 13))
        .child(div().text_size(12).font_medium().text_color(statusColor(t, look)).child(a ? agentStatus(a).word : statusWord(look))));
      if (!a && !plan && o.tagged) {
        left = left.child(stop(div().id("tag-pill").ml(8).min_w(0).cursor_pointer()
          .on_click((_e, cx) => { cx.stop_propagation(); openItem(o.tagged.eventId); })
          .child(chip(t, TAGGED_LABEL, C.orange, { h: 22, size: 11, fill: 0.18 }))));
      }
    }
    const waitPill = stop(h_flex().id("hdr-queue").flex_none().h(30).pl(5).pr(11).gap(7).items_center().rounded(9).cursor_pointer()
      .bg(alpha(red(t), 0.13)).border_1().border_color(alpha(red(t), 0.5)).hover((s) => s.bg(alpha(red(t), 0.22)))
      .on_click((_e, cx) => { cx.stop_propagation(); showInbox(); })
      .child(countPill(t, all.length, all.length > 0, { h: 21, size: 11.5 }))
      .child(div().text_size(12.5).font_medium().text_color(t.foreground).child("wait on you"))
      .when(hi > 0, (el) => el.child(div().text_size(12).font_semibold().text_color(red(t)).child(`· ${hi} high`))));
    const prev = prevLayout();
    return h_flex().id("hdr").size_full().px(12).gap(8).items_center().bg(t.chrome)
      .child(left)
      .child(waitPill)
      .child(button(t, "hdr-triage", "Triage", () => openTriage(), { kind: "outline", h: 30, icon: "zap", hint: "⌘E" }))
      .child(button(t, "hdr-new", "New orchestrator", () => openNew(), { kind: "outline", h: 30, icon: "plus" }))
      .when(Boolean(o), (el) => el.child(button(t, "hdr-close", "Close", () => openClose(o.id), { kind: "outline", h: 30, icon: "x", fg: red(t), border: alpha(red(t), 0.5) })))
      .child(div().id("hdr-back-wrap").flex_none().child(button(t, "hdr-layout", "My layout", () => toggleLayout(), { h: 30, icon: "arrow-left", hint: "⌘⇧O" }))
        .tooltip(prev ? `Switch back to ${prev}` : "Switch to the next layout"));
  }

  // ======================================================== over an agent's session
  agenthead(t) {
    const a = agentById(S("agent", null));
    const o = a ? orchById(a.orchestratorId) : selOrch();
    if (!a) {
      // An orchestrator whose terminal Herdr does not show (started elsewhere, or closed).
      if (!o) return div().size_full();
      return h_flex().id("agenthead").size_full().px(2).gap(10).items_center().bg(t.chrome)
        .child(icon("alert", 14, C.orange))
        .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.muted)
          .child(o.status === "failed" ? `${o.name} did not start: ${o.error ?? "unknown error"}` : o.terminalId ? `${o.name}'s terminal ${o.terminalId} is not in this Herdr.` : `${o.name} has no terminal yet.`));
    }
    const st = agentStatus(a);
    const its = live().find((e) => e.agentId === a.id);
    return h_flex().id("agenthead").size_full().px(2).gap(10).items_center().bg(t.chrome)
      .child(button(t, "ah-back", `Back to ${o?.name ?? "the"} chat`, () => showOrch(a.orchestratorId), { kind: "outline", h: 26, icon: "arrow-left", size: 12 }))
      .child(chip(t, st.word, statusColor(t, st.look), { h: 20 }))
      .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.muted).child(a.line ?? ""))
      .when(Boolean(its), (el) => el.child(button(t, "ah-item", "Its waiting item", () => openFull(its.id), { kind: "outline", h: 26, size: 12, icon: "expand", fg: t.accent, border: alpha(t.accent, 0.6) })));
  }

  // ======================================================== over a plan (the plan-review mod below it)
  planhead(t) {
    const ev = evOf(S("plan", null));
    if (!ev) return div().size_full();
    const o = orchById(ev.orchestratorId);
    const fromTriage = S("planFrom", null) === "triage";
    return h_flex().id("planhead").size_full().px(2).gap(10).items_center().bg(t.chrome)
      .when(fromTriage, (el) => el.child(button(t, "ph-triage", "Back to triage", () => backToTriage(ev.id), { kind: "solid", color: red(t), h: 26, icon: "zap", size: 12 })))
      .child(button(t, "ph-back", `Back to ${o?.name ?? "the"} chat`, () => showOrch(ev.orchestratorId), { kind: "outline", h: 26, icon: "arrow-left", size: 12 }))
      .child(planFacts(t, ev))
      .child(div().flex_1())
      .child(button(t, "ph-item", "Its waiting item", () => openFull(ev.id), { kind: "outline", h: 26, size: 12, icon: "expand", fg: t.accent, border: alpha(t.accent, 0.6) }))
      .when(Boolean(ev.agentId), (el) => el.child(button(t, "ph-agent", "Agent session", () => openAgent(ev.agentId), { kind: "outline", h: 26, size: 12, icon: "terminal" })));
  }

  // Images load in the background and show on a later frame: ask for a few more frames.
  kick(cx, key) {
    if (!cx || key === this.kicked) return;
    this.kicked = key;
    for (const ms of [400, 1200, 2500, 5000]) cx.timer.after(ms, (a) => a.notify());
  }

  followScroll(n) {
    const end = S("scrollEnd", 0);
    if (end !== this.seenEnd) { this.seenEnd = end; if (end && Date.now() - end < 3000) this.scroll.scroll_to_item(n - 1); }
  }

  // ======================================================== Waiting on me (main area)
  inbox(t, cx) {
    this.kick(cx, `${S("open", "")}`);
    const all = live();
    const open = S("open", null);
    const groups = [1, 2, 3].map((p) => ({ p, list: all.filter((e) => e.priority === p) })).filter((g) => g.list.length);
    const snoozed = (store.board?.queue ?? []).filter((e) => e.state === "snoozed").length;
    const back = handedBackOf(null);
    this.followScroll((groups.length || 1) + (back.length ? 1 : 0));
    return v_flex().id("inbox").size_full().bg(t.surface).rounded(10)
      .child(h_flex().h(54).flex_none().px(20).gap(12).items_center().border_b(1).border_color(t.border)
        .child(div().text_size(16).font_semibold().text_color(t.foreground).child("Waiting on me"))
        .child(div().min_w(0).truncate().text_size(12.5).text_color(t.dim).child(`${all.length} items from ${orchs().length} orchestrators · most urgent first${snoozed ? ` · ${snoozed} snoozed` : ""}`))
        .child(div().flex_1())
        .child(button(t, "in-triage", "Triage all", () => openTriage(), { kind: "solid", color: red(t), h: 30, px: 14, icon: "zap", hint: "⌘E" })))
      .child(h_flex().flex_1().min_h(0).items_start()
        .child(v_flex().id("inbox-scroll").flex_1().min_w(0).h_full().px(20).py(16).gap(18).overflow_y_scrollbar().track_scroll(this.scroll)
          .when(all.length === 0, (el) => el.child(v_flex().pt(80).gap(10).items_center()
            .child(icon("check", 40, C.green)).child(div().text_size(15).font_semibold().text_color(t.foreground).child("Nothing waits on you."))))
          .children(groups.map((g) => v_flex().flex_none().w_full().gap(8)
            .child(h_flex().gap(8).items_center()
              .child(div().size(8).rounded(4).bg(PRIO[g.p].color))
              .child(div().text_size(12).font_bold().text_color(PRIO[g.p].color).child(PRIO[g.p].name.toUpperCase()))
              .child(div().text_size(11.5).text_color(t.dim).child(`${g.list.length} · ${PRIO[g.p].why}`)))
            .children(g.list.map((e) => card(this, t, e, { open: open === e.id, showOrch: true, idp: "g" })))))
          .when(back.length > 0, (el) => el.child(this.handedBackGroup(t, back, open, { showOrch: true, idp: "hb" }))))
        .child(v_flex().id("inbox-activity").w(300).flex_none().h_full().px(10).py(16).gap(2).border_l(1).border_color(t.border).overflow_y_scrollbar()
          .child(h_flex().gap(8).items_center().px(10).pb(2)
            .child(icon("activity", 13, t.dim))
            .child(div().text_size(12).font_bold().text_color(t.dim).child("ACTIVITY")))
          .child(div().px(10).pb(8).text_size(11.5).text_color(t.dim).child("What ended. Not waiting, not counted."))
          .children(feed().slice(0, 12).map((e, n) => this.activityRow(t, e, "ia", n).child(div().flex_none().child(badge(orchById(e.orchestratorId), 15)))))));
  }

  // Items handed back to an agent or an orchestrator: still live, shown apart and dim, not counted.
  handedBackGroup(t, list, open, o) {
    return v_flex().flex_none().w_full().gap(8)
      .child(h_flex().gap(8).items_center()
        .child(icon("arrow-left", 12, C.purple))
        .child(div().text_size(12).font_bold().text_color(C.purple).child("WITH ORCHESTRATORS AND AGENTS"))
        .child(div().text_size(11.5).text_color(t.dim).child(`${list.length} · handed back, not waiting on you`)))
      .children(list.map((e) => card(this, t, e, { open: open === e.id, showOrch: o.showOrch, idp: o.idp })));
  }

  // ======================================================== the full context (main area)
  zoom(t, ev, n) {
    const imgs = imagesOf(ev);
    const a = mainArea();
    return v_flex().id("zoom").size_full().bg(t.surface).rounded(10)
      .child(h_flex().h(46).flex_none().px(16).gap(10).items_center().border_b(1).border_color(t.border)
        .child(button(t, "zoom-back", "Back to full context", () => closeZoom(), { kind: "outline", h: 28, icon: "arrow-left" }))
        .child(div().min_w(0).truncate().text_size(12.5).text_color(t.muted).child(ev.title))
        .child(div().flex_1())
        .when(imgs.length > 1, (el) => el
          .child(button(t, "zoom-prev", "", () => set("zoom", (n + imgs.length - 1) % imgs.length), { kind: "outline", h: 28, px: 7, icon: "arrow-left" }))
          .child(div().text_size(12).font_medium().text_color(t.foreground).child(`Image ${n + 1} of ${imgs.length}`))
          .child(button(t, "zoom-next", "", () => set("zoom", (n + 1) % imgs.length), { kind: "outline", h: 28, px: 7, icon: "arrow-right" }))))
      .child(div().flex_1().min_h(0).p(20).child(zoomView(this, t, ev, n, { w: a.w - 40, h: a.h - 46 - 40 - 36 })));
  }

  context(t, cx) {
    const ev = evOf(S("full", null));
    if (!ev) return v_flex().size_full().bg(t.surface).rounded(10).items_center().justify_center().text_color(t.dim).child("No item open");
    const fill = S("cmtFill", null);
    if (fill && fill.ts !== this.seenFill) { this.seenFill = fill.ts; this.commentInput.set_value(fill.text); }
    const z = S("zoom", null);
    this.kick(cx, `${ev.id}/${z}`);
    if (z != null && imagesOf(ev)[z]) return this.zoom(t, ev, z);
    const parts = fullParts(this, t, ev, { idp: "full", split: true });
    const go = S("cmtGo", 0);
    if (go && go !== this.seenGo) { this.seenGo = go; if (Date.now() - go < 3000) cx.timer.after(10, (acx) => this.commentSend?.(acx)); }
    if (this.shownItem !== ev.id) {
      this.shownItem = ev.id;
      this.scroll.scroll_to_item(0);
      cx.timer.after(60, (acx) => { this.scroll.scroll_to_item(0); acx.notify(); });
    }
    this.followScroll(parts.length + 3);
    const back = inInbox() ? "Back to Waiting on me" : `Back to ${selOrch()?.name ?? "the"} chat`;
    return v_flex().id("context").size_full().bg(t.surface).rounded(10)
      .child(h_flex().h(46).flex_none().px(16).gap(10).items_center().border_b(1).border_color(t.border)
        .child(button(t, "item-back", back, () => closeFull(), { kind: "outline", h: 28, icon: "arrow-left" }))
        .child(div().flex_1())
        .child(div().text_size(11.5).text_color(t.dim).child(ev.kind === "review" ? "Review report" : "Full context")))
      .child(v_flex().id("item-scroll").flex_1().min_h(0).px(26).pb(10).gap(20).overflow_y_scrollbar().track_scroll(this.scroll)
        .child(div().flex_none().h(0))
        .children(parts.map((p) => v_flex().flex_none().w_full().max_w(900).child(p)))
        .child(v_flex().flex_none().w_full().max_w(900).child(askBox(this, t, ev, { noInput: true })))
        .child(div().id("item-end").w_full().h(16).flex_none()))
      .child(h_flex().flex_none().px(26).py(10).border_t(1).border_color(t.border).bg(t.chrome).rounded_b(10)
        .child(v_flex().w_full().max_w(900).child(askComposer(this, t, ev))));
  }

  // ======================================================== side panel
  waitingTab(t, o) {
    const list = liveOf(o.id);
    const open = S("open", null);
    const full = S("full", null);
    const snoozed = (store.board?.queue ?? []).filter((e) => e.state === "snoozed" && e.orchestratorId === o.id).length;
    const note = snoozed ? [div().px(4).pt(2).text_size(11).text_color(t.dim).child(`${snoozed} snoozed; they come back on their own.`)] : [];
    const backList = handedBackOf(o.id);
    const back = backList.length ? [div().h(4), this.handedBackGroup(t, backList, open, { idp: "wb" })] : [];
    if (!list.length) return [v_flex().pt(40).gap(8).items_center().child(icon("check", 30, C.green)).child(div().text_size(12.5).text_color(t.dim).child("Nothing waits on you here.")), ...note, ...back];
    return [...list.map((e) => card(this, t, e, { idp: "w", open: open === e.id, selected: full === e.id })), ...note, ...back];
  }

  agentsTab(t, o) {
    const list = agentsOf(o.id);
    if (!list.length) return [div().p(14).text_size(12.5).text_color(t.dim).child("No agents yet. The orchestrator starts them after you plan the first task.")];
    const shown = S("agent", null);
    return list.map((a) => {
      const st = agentStatus(a);
      const needs = a.waiting > 0 || st.look === "lost";
      const c = statusColor(t, a.waiting > 0 ? "blocked" : st.look);
      const on = shown === a.id;
      return stop(h_flex().id(`ag-${a.id}`).flex_none().px(12).py(10).gap(11).items_start().rounded(10).cursor_pointer()
        .bg(on ? t.selected : a.waiting > 0 ? alpha(red(t), 0.09) : alpha(t.foreground, 0.035))
        .border_1().border_color(on ? alpha(colorOf(o.id), 0.7) : a.waiting > 0 ? alpha(red(t), 0.45) : st.look === "waiting" ? alpha(C.orange, 0.35) : t.border)
        .when(st.look === "done", (el) => el.opacity(0.7))
        .hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => { cx.stop_propagation(); if (on) showOrch(o.id); else openAgent(a.id); })
        .child(h_flex().size(28).flex_none().rounded(8).bg(alpha(c, 0.14)).items_center().justify_center().child(statusIcon(t, a.waiting > 0 ? "blocked" : st.look, 15)))
        .child(v_flex().flex_1().min_w(0).gap(4)
          .child(h_flex().gap(6).items_center()
            .child(div().flex_1().min_w(0).truncate().text_size(12.5).font_semibold().text_color(t.foreground).child(a.name))
            .child(div().flex_none().text_size(11).text_color(t.dim).child(ago(a.since))))
          .child(div().text_size(11.5).line_height("16px").max_h(32).overflow_hidden().text_color(needs ? t.foreground : t.muted).child(a.line ?? st.word))
          .child(h_flex().gap(5)
            .child(chip(t, st.word, t.muted, { h: 18, size: 10 }))
            .when(a.waiting > 0, (el) => el.child(chip(t, `${a.waiting} wait${a.waiting === 1 ? "s" : ""} on you`, red(t), { h: 18, size: 10 })))
            .when(a.personActiveUntil > Date.now(), (el) => el.child(chip(t, "you're in it", C.teal, { h: 18, size: 10 })))
            .children((a.locks ?? []).map((l) => chip(t, l.name, l.role === "holds" ? C.teal : C.orange, { h: 18, size: 10, icon: "lock" }))))));
    });
  }

  // Activity: what ended. Quiet: grey, small, no count, nothing to press.
  activityRow(t, e, idp, n) {
    const o = orchById(e.orchestratorId);
    const mine = e.state === "answered" || e.state === "resolved";
    return h_flex().id(`${idp}-ev-${n}`).flex_none().px(10).py(8).gap(10).items_start().rounded(8)
      .child(h_flex().size(22).flex_none().rounded(11).bg(alpha(mine ? C.green : t.muted, 0.16)).items_center().justify_center()
        .child(icon(ACTIVITY_ICON[e.kind] ?? "info", 12, mine ? C.green : t.muted)))
      .child(v_flex().flex_1().min_w(0).gap(2)
        .child(div().text_size(12).line_height("17px").text_color(t.muted).child(e.title))
        .child(div().text_size(10.5).text_color(t.dim).child(`${e.from || o?.name || ""} · ${e.state} · ${ago(e.at)}`)));
  }

  activityTab(t, o) {
    const list = feed(o.id);
    return [
      h_flex().flex_none().px(10).pt(2).pb(4).gap(7).items_center()
        .child(icon("activity", 13, t.dim))
        .child(div().text_size(11.5).text_color(t.dim).child("What ended. Nothing here waits on you.")),
      ...(list.length ? list.map((e, n) => this.activityRow(t, e, "pa", n)) : [div().p(10).text_size(12).text_color(t.dim).child("No activity yet.")]),
    ];
  }

  panel(t, cx) {
    this.kick(cx, `${S("sel", "")}/${S("open", "")}/${S("tab", "")}`);
    const o = selOrch();
    if (!o) return v_flex().size_full().bg(t.surface).rounded(10).items_center().justify_center().text_size(12.5).text_color(t.dim).child("No orchestrator yet.");
    const tab = ["agents", "activity"].includes(S("tab", "waiting")) ? S("tab", "waiting") : "waiting";
    const its = liveOf(o.id);
    const hot = highCount(its) > 0;
    const body = tab === "agents" ? this.agentsTab(t, o) : tab === "activity" ? this.activityTab(t, o) : this.waitingTab(t, o);
    this.followScroll(body.length);
    const tabBtn = (k, txt, n, hotPill) => stop(h_flex().id(`pt-${k}`).h(44).px(10).gap(7).items_center().cursor_pointer()
      .border_b(2).border_color(tab === k ? colorOf(o.id) : "#00000000")
      .text_size(13).font_semibold().text_color(tab === k ? t.foreground : t.dim).hover((s) => s.text_color(t.foreground))
      .on_click((_e, cx) => { cx.stop_propagation(); set("tab", k); })
      .child(txt).when(n != null, (el) => el.child(countPill(t, n, hotPill, { h: 18, size: 10.5 }))));
    return v_flex().id("panel").size_full().bg(t.surface).rounded(10)
      .child(h_flex().flex_none().h(44).px(8).gap(4).items_end().border_b(1).border_color(t.border)
        .child(tabBtn("waiting", "Waiting", its.length, hot))
        .child(tabBtn("agents", "Agents", agentsOf(o.id).length, false))
        .child(tabBtn("activity", "Activity", null, false)))
      .child(v_flex().id(`panel-scroll-${tab}`).flex_1().min_h(0).p(10).gap(8).overflow_y_scrollbar().track_scroll(this.scroll).children(body));
  }

  // ======================================================== New orchestrator dialog
  // The workspace chosen: the one used last if the board still lists it, else the first.
  chosenWorkspace() {
    const list = workspaces();
    const last = S("newWs", null);
    return list.find((w) => w.id === (this.ws ?? last))?.id ?? list[0]?.id ?? null;
  }

  // The model chosen: opus (the configured default) until Fable is picked. Clicks are not remembered
  // between dialogs, so a new orchestrator starts on the default again.
  chosenModel() {
    return MODELS.find((m) => m.id === (this.model ?? S("newModel", null)))?.id ?? MODELS[0].id;
  }

  createFromDialog(cx) {
    const name = slugify(this.name.value());
    const ws = this.chosenWorkspace();
    if (!name || !ws || orchs().some((o) => o.name === name)) return;
    set("newWs", ws);
    closeOverlay(props().overlay);
    createOrch(name, ws, MODELS.find((m) => m.id === this.chosenModel())?.override ?? null);
    cx?.notify();
  }

  newDialog(t, cx) {
    const p = props();
    const fill = S("newTitle", null);
    if (fill && fill.ts !== this.seenTitle) { this.seenTitle = fill.ts; this.name.set_value(fill.text); }
    const go = S("newGo", 0);
    if (go && go !== this.seenGo) { this.seenGo = go; if (Date.now() - go < 3000) cx.timer.after(10, (acx) => this.createFromDialog(acx)); }
    const title = this.name.value();
    const name = slugify(title);
    const taken = name !== "" && orchs().some((o) => o.name === name);
    const list = workspaces();
    const ws = this.chosenWorkspace();
    const ok = Boolean(name) && !taken && ws != null;
    const input = stop(div().child(Input.new(this.name).h(34).px(10).rounded(7).border_1().border_color(t.border).bg(t.background).text_size(13).text_color(t.foreground)));
    // One selection card, for the workspace and the model alike.
    const choice = (id, title, detail, on, onPick) => v_flex().id(id).flex_1().min_w(0).gap(3).px(12).py(10).rounded(8).cursor_pointer()
      .border_1().border_color(on ? t.accent : t.border).bg(on ? alpha(t.accent, 0.12) : t.background)
      .hover((s) => s.bg(on ? alpha(t.accent, 0.16) : t.hover))
      .on_click((_e, c) => { c.stop_propagation(); onPick(); c.notify(); })
      .child(h_flex().items_center().gap(6)
        .child(div().flex_1().min_w(0).truncate().text_size(13).font_semibold().text_color(on ? t.foreground : t.muted).child(title))
        .when(on, (el) => el.child(icon("check", 13, t.accent))))
      .child(div().truncate().text_size(10.5).text_color(t.dim).child(detail));
    const card = (w) => choice(`new-ws-${w.id}`, w.label, w.path ?? "its own folder, no repos", w.id === ws, () => { this.ws = w.id; });
    const model = this.chosenModel();
    return v_flex().id("new").size_full().bg(t.popover ?? t.surface).p(22).gap(16)
      .child(h_flex().items_center().gap(10)
        .child(h_flex().size(30).rounded(8).bg(colorOf(name || "new")).items_center().justify_center().text_size(15).font_bold().text_color("#ffffff").child((name || "n")[0].toUpperCase()))
        .child(div().flex_1().text_size(16).font_semibold().text_color(t.foreground).child("New orchestrator"))
        .child(button(t, "new-x", "", () => closeOverlay(p.overlay), { h: 26, px: 6, icon: "x", size: 13 })))
      .child(v_flex().gap(6)
        .child(label(t, "Title"))
        .child(input)
        .child(div().h(14).truncate().text_size(11).text_color(taken ? red(t) : t.dim)
          .child(taken ? `"${name}" is taken` : name && name !== title ? `name: ${name}` : "")))
      .child(v_flex().gap(6)
        .child(label(t, "Workspace"))
        .child(list.length === 0
          ? div().text_size(12).text_color(t.dim).child("The board lists no workspaces: update orch.")
          : h_flex().gap(8).children(list.map(card))))
      .child(v_flex().gap(6)
        .child(label(t, "Model"))
        .child(h_flex().gap(8).children(MODELS.map((m) => choice(`new-model-${m.id}`, m.label, m.detail, m.id === model, () => { this.model = m.id; })))))
      .child(div().flex_1())
      .child(h_flex().gap(8).items_center()
        .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.dim).child("orch starts it in a new Herdr space."))
        .child(button(t, "new-cancel", "Cancel", () => closeOverlay(p.overlay), { kind: "outline", h: 30 }))
        .child(button(t, "new-create", "Create", (c) => this.createFromDialog(c), { kind: "solid", color: C.teal, h: 30, px: 14, disabled: !ok, hint: "Enter" })));
  }

  // ======================================================== Close orchestrator dialog
  confirmClose(cx) {
    const p = props();
    closeAll();
    closeOverlay(p.overlay);
    closeOrch(p.orchestratorId, this.agents);
    cx?.notify();
  }

  closeDialog(t, cx) {
    const p = props();
    const o = orchById(p.orchestratorId);
    const fill = S("closeMode", null);
    if (fill && fill.ts !== this.seenMode) { this.seenMode = fill.ts; if (["release", "close"].includes(fill.mode)) this.agents = fill.mode; }
    const go = S("closeGo", 0);
    if (go && go !== this.seenGo) { this.seenGo = go; if (Date.now() - go < 3000) cx.timer.after(10, (acx) => this.confirmClose(acx)); }
    const n = o ? agentsOf(o.id).length : 0;
    const choice = (key, title, detail) => {
      const on = this.agents === key;
      return v_flex().id(`close-${key}`).flex_1().min_w(0).gap(3).px(12).py(10).rounded(8).cursor_pointer()
        .border_1().border_color(on ? t.accent : t.border).bg(on ? alpha(t.accent, 0.12) : t.background)
        .hover((s) => s.bg(on ? alpha(t.accent, 0.16) : t.hover))
        .on_click((_e, c) => { c.stop_propagation(); this.agents = key; c.notify(); })
        .child(h_flex().items_center().gap(6)
          .child(div().flex_1().min_w(0).truncate().text_size(13).font_semibold().text_color(on ? t.foreground : t.muted).child(title))
          .when(on, (el) => el.child(icon("check", 13, t.accent))))
        .child(div().text_size(10.5).line_height("14px").text_color(t.dim).child(detail));
    };
    return v_flex().id("close").size_full().bg(t.popover ?? t.surface).p(22).gap(16)
      .child(h_flex().items_center().gap(10)
        .child(badge(o, 30))
        .child(div().flex_1().min_w(0).truncate().text_size(16).font_semibold().text_color(t.foreground).child(`Close ${o?.name ?? "this orchestrator"}?`))
        .child(button(t, "close-x", "", () => closeOverlay(p.overlay), { h: 26, px: 6, icon: "x", size: 13 })))
      .child(v_flex().gap(6)
        .child(label(t, "Agents"))
        .child(h_flex().gap(8)
          .child(choice("release", "Keep their sessions (release)", "Its agents keep running. orch stops supervising them."))
          .child(choice("close", "End them (close)", "orch archives each transcript and ends the session. Worktrees stay."))))
      .child(div().text_size(11.5).line_height("16px").text_color(t.dim)
        .child(`${n === 0 ? "It has no live agents. " : ""}orch archives ${o?.name ?? "it"}, saves its transcript, ends its terminal and Herdr space. Items waiting on you stay until you resolve them.`))
      .child(div().flex_1())
      .child(h_flex().gap(8).items_center()
        .child(div().flex_1())
        .child(button(t, "close-cancel", "Cancel", () => closeOverlay(p.overlay), { kind: "outline", h: 30 }))
        .child(button(t, "close-go", "Close", (c) => this.confirmClose(c), { kind: "solid", color: red(t), h: 30, px: 14, disabled: !o })));
  }

  render(cx) {
    if (this.role === "toggle") return div();
    touch();
    const t = theme();
    switch (this.role) {
      case "brand": return this.brand(t);
      case "header": return this.header(t);
      case "agenthead": return this.agenthead(t);
      case "planhead": return this.planhead(t);
      case "inbox": return this.inbox(t, cx);
      case "context": return this.context(t, cx);
      case "panel": return this.panel(t, cx);
      case "new": return this.newDialog(t, cx);
      case "close": return this.closeDialog(t, cx);
      case "triage": return v_flex().id("triage-root").size_full().track_focus(this.handle).on_key_down((e, cx) => this.triage.key(e, cx))
        .child(this.triage.render(t, () => closeOverlay(props().overlay)));
      case "spacer": return div().size_full();
      default: return this.rail(t);
    }
  }
}

