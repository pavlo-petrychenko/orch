// triage.js: one waiting event at a time with the look of the full context: its blocks, its options or
// its kind's actions as cards (pick one), Ask beside it, and a "3 of 9" progress bar. Scope: all, or one
// orchestrator. Keys (when the Ask field does not have the keyboard): 1-9 pick, Enter answer, ← back,
// → next, S snooze. A plan has no answer here: its main button opens it in plan review, and it stays.
// Every answer goes through `orch ui` (ui.js); the deck marks it handled at once and the board catches up.

import { ScrollHandle } from "gpui-base";
import { PRIO, C, kindOf, actionsOf, until } from "./data.js";
import { fullParts, askThread, askComposer } from "./queue.js";
import {
  div, h_flex, v_flex, alpha, red, stop, icon, button,
  S, live, evOf, orchs, orchById, isStale, keep, removeNow, snooze, doAction, openComment, openPlan,
} from "./ui.js";
import { colorOf } from "./data.js";

export class Triage {
  constructor(view, scope, at = null) {
    this.view = view;
    this.scope = scope ?? "all";
    // The deck is the queue when Triage opened; handled events stay in it, marked.
    this.ids = live().map((e) => e.id);
    this.handled = {};
    this.choice = {};
    this.at = Math.max(0, this.firstPending());
    if (at) { const i = this.list().findIndex((x) => x.id === at); if (i >= 0) this.at = i; }
    this.seenCmd = [].concat(S("triCmd", null) ?? []).at(-1)?.ts ?? 0;
    this.scroll = ScrollHandle.new();
    this.reveal = false;
  }

  // New events that arrived while Triage is open join the end of the deck.
  list() {
    for (const e of live()) if (!this.ids.includes(e.id)) this.ids.push(e.id);
    return this.ids.map((id) => evOf(id)).filter((e) => e && (this.scope === "all" || e.orchestratorId === this.scope));
  }

  // Handled here, or gone from the queue (answered elsewhere, resolved, snoozed).
  status(ev) {
    if (this.handled[ev.id]) return this.handled[ev.id];
    return ev.state === "open" || ev.state === "stale" ? "pending" : "handled";
  }

  firstPending(from = -1) {
    const list = this.list();
    for (let k = 1; k <= list.length; k++) {
      const j = (from + k + list.length) % list.length;
      if (this.status(list[j]) === "pending") return j;
    }
    return -1;
  }

  pickOf(ev) {
    const ops = actionsOf(ev);
    return this.choice[ev.id] ?? ops.find((x) => x.rec)?.key ?? ops[0]?.key;
  }

  move(by, cx) {
    const n = this.list().length;
    if (!n) return;
    this.at = (this.at + by + n) % n;
    this.view.askInput.set_value("");
    cx.notify();
  }

  mark(ev, what, cx) {
    this.handled[ev.id] = what;
    const next = this.firstPending(this.at);
    if (next >= 0) this.at = next;
    this.view.askInput.set_value("");
    cx.notify();
  }

  act(what, ev, cx) {
    if (!ev || this.status(ev) !== "pending") return;
    if (what === "answer") {
      if (isStale(ev)) { removeNow(ev); return this.mark(ev, "removed", cx); }
      // A plan opens in plan review in the main area: triage closes; the plan head has "Back to triage".
      if (ev.kind === "plan_review") { openPlan(ev, "triage"); return; }
      const op = actionsOf(ev).find((x) => x.key === this.pickOf(ev));
      if (!op) return;
      // An answer that needs words (Request changes, Can't do it) goes on in the full context.
      if (op.comment) return openComment(ev, op);
      doAction(ev, op);
      this.mark(ev, "answered", cx);
    } else if (what === "snooze") { snooze(ev); this.mark(ev, "snoozed", cx); }
    else if (what === "skip") this.mark(ev, "skipped", cx);
    else if (what === "keep") { keep(ev); cx.notify(); }
  }

  key(e, cx) {
    if (this.view.inputFocused) return;
    const ev = this.list()[this.at];
    const k = e.key;
    if (k === "right") this.move(1, cx);
    else if (k === "left") this.move(-1, cx);
    else if (k === "enter") this.act("answer", ev, cx);
    else if (k === "s") this.act("snooze", ev, cx);
    else if (/^[1-9]$/.test(k) && ev && actionsOf(ev)[Number(k) - 1]) { this.choice[ev.id] = actionsOf(ev)[Number(k) - 1].key; this.reveal = true; cx.notify(); }
    else return;
    cx.stop_propagation();
  }

  top(t, list, close) {
    const all = this.ids.map((id) => evOf(id)).filter(Boolean);
    const count = (o) => all.filter((e) => (!o || e.orchestratorId === o) && this.status(e) === "pending").length;
    const done = list.filter((e) => this.status(e) !== "pending").length;
    const scope = (id, text, color) => {
      const on = id === this.scope;
      return stop(h_flex().id(`scope-${id}`).flex_none().h(26).px(10).gap(6).items_center().rounded(13).cursor_pointer()
        .bg(on ? t.selected : "#00000000").border_1().border_color(t.border).hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => { cx.stop_propagation(); this.scope = id; this.at = Math.max(0, this.firstPending()); cx.notify(); })
        .when(Boolean(color), (el) => el.child(div().size(8).rounded(2).bg(color)))
        .child(div().text_size(11.5).text_color(on ? t.foreground : t.muted).child(text))
        .child(div().text_size(11).font_semibold().text_color(t.dim).child(String(count(id === "all" ? null : id)))));
    };
    return v_flex().flex_none().px(20).pt(14).pb(12).gap(10).border_b(1).border_color(t.border)
      .child(h_flex().gap(10).items_center()
        .child(h_flex().size(28).flex_none().rounded(8).bg(red(t)).items_center().justify_center().child(icon("zap", 16, "#ffffff")))
        .child(div().text_size(16).font_bold().text_color(t.foreground).child("Triage"))
        .child(div().text_size(15).font_semibold().text_color(t.foreground).child(list.length ? `${Math.min(this.at + 1, list.length)} of ${list.length}` : "0 of 0"))
        .child(div().text_size(12).text_color(t.dim).child(`${done} handled`))
        .child(div().flex_1())
        .child(scope("all", "All"))
        .children(orchs().map((o) => scope(o.id, o.name, colorOf(o.id))))
        .child(div().w(4))
        .child(button(t, "tri-close", "", () => close(), { h: 28, px: 6, icon: "x", size: 14 })))
      .child(h_flex().gap(4).children(list.map((e, n) => {
        const st = this.status(e);
        const c = st !== "pending" ? C.green : PRIO[e.priority].color;
        return stop(div().id(`seg-${e.id}`).flex_1().h(6).rounded(3).cursor_pointer().bg(n === this.at ? c : alpha(c, st !== "pending" ? 0.8 : 0.35))
          .when(n === this.at, (el) => el.h(8))
          .on_click((_e, cx) => { cx.stop_propagation(); this.at = n; cx.notify(); }));
      })));
  }

  bottom(t, ev) {
    const o = orchById(ev.orchestratorId);
    const stale = isStale(ev);
    const k = kindOf(ev.kind);
    const plan = ev.kind === "plan_review";
    const op = actionsOf(ev).find((x) => x.key === this.pickOf(ev));
    const bad = op?.tone === "red";
    const color = stale ? t.muted : bad ? red(t) : k.color;
    const ic = stale ? "x" : bad ? "ban" : op?.comment ? "pen" : (op?.icon ?? k.icon);
    const opened = Boolean(plan && S("opened", {})[ev.id]);
    const name = o?.name ?? "the orchestrator";
    const hint = stale ? `${name} removes it ${ev.staleRemoveAt ? until(ev.staleRemoveAt) : "soon"} anyway.`
      : plan ? (opened ? "Opened before. It stays here until you decide in plan review." : "Opens the plan in plan review; you can come back to triage from there.")
        : ev.orchestratorClosed ? `${name} is closed (orchestrator closed). Your answer goes to ${ev.agent ?? "its agent"}.`
          : `Your answer goes to ${ev.agent ?? name}.`;
    const main = stale ? "Remove now" : plan ? "Open in plan review" : op?.comment ? `${op.label}…` : `Answer: ${op?.short ?? op?.label ?? ""}`;
    return h_flex().h(58).flex_none().px(20).gap(6).items_center().border_t(1).border_color(t.border)
      .child(button(t, "tri-back", "Back", (cx) => this.move(-1, cx), { kind: "outline", h: 32, icon: "arrow-left" }))
      .child(button(t, "tri-skip", "Skip", (cx) => this.act("skip", ev, cx), { kind: "outline", h: 32 }))
      .child(button(t, "tri-snooze", "Snooze 1h", (cx) => this.act("snooze", ev, cx), { kind: "outline", h: 32, icon: "snooze", hint: "S" }))
      .child(button(t, "tri-next", "Next", (cx) => this.move(1, cx), { kind: "outline", h: 32 }))
      .child(div().flex_1().min_w(0).truncate().px(10).text_size(11.5).text_color(t.dim).child(hint))
      .when(stale, (el) => el.child(button(t, "tri-keep", "Keep it", (cx) => this.act("keep", ev, cx), { kind: "outline", h: 32 })))
      .child(button(t, "tri-answer", main, (cx) => this.act("answer", ev, cx),
        { kind: "solid", color, fg: color === C.yellow ? "#1c1a14" : undefined, h: 34, px: 16, icon: ic, hint: "⏎", size: 12.5 }));
  }

  // Test hook: `herdr-app do orch.tri-<next|back|answer|snooze|skip|keep|pick2>`. The hooks queue up:
  // the dialog may draw again only after several of them, so it runs each new one in order.
  drive() {
    for (const c of [].concat(S("triCmd", null) ?? [])) {
      if (c.ts <= this.seenCmd) continue;
      this.seenCmd = c.ts;
      this.run(c);
    }
  }

  run(c) {
    const cx = { notify() {} };
    const ev = this.list()[this.at];
    if (c.cmd === "next") this.move(1, cx);
    else if (c.cmd === "back") this.move(-1, cx);
    else if (c.cmd.startsWith("pick")) { const op = ev && actionsOf(ev)[Number(c.cmd.slice(4)) - 1]; if (op) { this.choice[ev.id] = op.key; this.reveal = true; } }
    else this.act(c.cmd, ev, cx);
  }

  render(t, close) {
    this.drive();
    const list = this.list();
    if (this.at >= list.length) this.at = 0;
    const ev = list[this.at];
    const pending = list.filter((e) => this.status(e) === "pending").length;
    let body;
    if (!ev || pending === 0) {
      body = v_flex().flex_1().items_center().justify_center().gap(12)
        .child(icon("check", 40, C.green))
        .child(div().text_size(16).font_semibold().text_color(t.foreground).child(list.length ? "All done here." : "Nothing waits on you here."))
        .child(button(t, "tri-done", "Close", () => close(), { kind: "outline", h: 30 }));
    } else if (this.status(ev) !== "pending") {
      const st = this.status(ev);
      body = v_flex().flex_1().items_center().justify_center().gap(10)
        .child(icon(st === "skipped" ? "chevron-right" : "check", 34, st === "skipped" ? t.muted : C.green))
        .child(div().text_size(15).font_semibold().text_color(t.foreground).child(ev.title))
        .child(div().text_size(12.5).text_color(t.dim).child(st === "skipped" ? "Skipped; it stays in the queue." : `${st[0].toUpperCase()}${st.slice(1)}.`));
    } else {
      const parts = fullParts(this.view, t, ev, {
        idp: "tri", width: 1180 - 330 - 48 - 12,
        triage: { selected: this.pickOf(ev), onPick: (key, cx) => { this.choice[ev.id] = key; cx.notify(); } },
        onFreeSent: () => this.mark(ev, "answered", { notify() {} }),
        freeSlot: "triage",
      });
      if (this.shown !== ev.id) { this.shown = ev.id; this.scroll.scroll_to_item(0); }
      if (this.reveal) {
        this.reveal = false;
        const ob = ev.blocks.findIndex((b) => b.type === "options");
        this.scroll.scroll_to_item(ob >= 0 ? 3 + ob : parts.length);
      }
      body = h_flex().flex_1().min_h(0)
        .child(v_flex().id("tri-item").flex_1().min_w(0).h_full().px(24).pb(18).gap(20).overflow_y_scrollbar().track_scroll(this.scroll)
          .child(div().flex_none().h(0)).children(parts).child(div().flex_none().h(6)))
        .child(v_flex().w(330).flex_none().h_full().border_l(1).border_color(t.border).bg(t.chrome)
          .child(v_flex().id("tri-ask").flex_1().min_h(0).p(16).overflow_y_scrollbar().child(askThread(this.view, t, ev, { noInput: true })))
          .child(div().flex_none().p(12).border_t(1).border_color(t.border).child(askComposer(this.view, t, ev, { stack: true }))));
    }
    return v_flex().size_full().bg(t.popover ?? t.surface).text_size(12)
      .child(this.top(t, list, close))
      .child(body)
      .when(Boolean(ev) && pending > 0 && this.status(ev) === "pending", (el) => el.child(this.bottom(t, ev)))
      .when(Boolean(ev) && pending > 0 && this.status(ev) !== "pending", (el) => el.child(h_flex().h(58).px(20).gap(6).items_center().border_t(1).border_color(t.border)
        .child(button(t, "tri-back2", "Back", (cx) => this.move(-1, cx), { kind: "outline", h: 32, icon: "arrow-left" }))
        .child(button(t, "tri-next2", "Next", (cx) => this.move(1, cx), { kind: "solid", h: 32 }))));
  }
}
