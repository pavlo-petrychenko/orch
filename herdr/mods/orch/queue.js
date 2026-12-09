// queue.js: events as cards, the short context a card shows in place (level 1), and the full context
// (level 2). An event is a kind (it decides the buttons) plus content blocks (they decide the content).
// Every block type of orch's contract has one renderer here; a type this mod does not know is skipped.
// A review gets a results-report layout. A plan_review shows no plan content: only where to review it.

import { TextView, Input } from "gpui-base";
import { image } from "gpui-kit";
import { exec } from "herdr";
import { KIND, PRIO, C, kindOf, actionsOf, imagesOf, ago, until, isPerson, personAvatar } from "./data.js";
import { store, imagePath, isPending, pendingFor } from "./store.js";
import {
  div, h_flex, v_flex, alpha, red, stop, icon, kindTile, chip, prioChip, kindChip, badge, button, label,
  S, set, orchById, agentById, isStale, isHandedBack, openItem, openFull, openZoom, doAction, closeComment, snooze, keep, removeNow, ask,
  answerFree, denyWith, openAgent, showOrch, contentWidth, openPlan, board,
} from "./ui.js";

const MONO = "Menlo";

const section = (t, title, el, color) => v_flex().gap(9).child(label(t, title, color)).child(el);
const panelBox = (t) => v_flex().p(14).rounded(10).bg(t.background).border_1().border_color(t.border);
const dot = (t, c) => div().mt(7).size(5).flex_none().rounded(3).bg(c ?? t.muted);
const arrow = (t) => h_flex().flex_none().items_center().text_size(13).text_color(t.dim).child("→");

export const openUrl = (url) => { if (/^https?:\/\//.test(url)) exec("open", [url]).catch(() => null); };
const copyText = (text) => exec("/bin/sh", ["-c", 'printf %s "$1" | pbcopy', "copy", text]).catch(() => null);

function md(t, id, text, o = {}) {
  return div().w_full().text_size(o.size ?? 13.5).line_height(o.lh ?? "20px").text_color(o.color ?? t.foreground)
    .child(TextView.markdown(id, text).selectable(true));
}

const agentName = (ev) => ev.agent ?? (ev.agentId ? agentById(ev.agentId)?.name : null);
// A closed orchestrator's item stays until it is resolved; the note says nobody is on the other end.
const closedNote = (ev) => (ev.orchestratorClosed ? div().flex_none().text_color(C.orange).font_medium().child("(orchestrator closed)") : null);
const orchName = (ev) => orchById(ev.orchestratorId)?.name ?? String(ev.from ?? "").split(" / ")[0];

// ---------------------------------------------------------------- built-in visuals
function timeline(t, steps) {
  const tone = (st) => ({ done: C.green, wait: C.orange, fail: red(t), todo: t.dim }[st] ?? t.dim);
  const box = (s) => v_flex().flex_1().min_w(0).gap(3).px(10).py(8).rounded(8)
    .bg(alpha(tone(s.status), 0.1)).border_1().border_color(alpha(tone(s.status), 0.55))
    .child(h_flex().gap(6).items_center()
      .child(icon(s.status === "done" ? "tick" : s.status === "fail" ? "x" : s.status === "wait" ? "pause" : "clock", 12, tone(s.status)))
      .child(div().truncate().text_size(12).font_semibold().text_color(t.foreground).child(s.at)))
    .child(div().truncate().text_size(11).text_color(t.muted).child(s.label))
    .when(Boolean(s.note), (el) => el.child(div().truncate().text_size(11).text_color(tone(s.status)).child(s.note)));
  return h_flex().gap(8).items_stretch().children(steps.flatMap((s, i) => (i ? [arrow(t), box(s)] : [box(s)])));
}

// Each PR is a card of one fixed width with its chips one under the other, so a chip never leaves its card.
// An arrow and its card wrap together: a long stack goes on to a second row instead of past the edge.
const PR_CARD_W = 150;
function prStack(t, b) {
  const ok = (s) => /✓|green|pass|approv|ok/i.test(s);
  const tag = (text, good, iconName) => h_flex().max_w(PR_CARD_W - 20).min_w(0).h(18).px(6).gap(4).items_center().rounded(5)
    .bg(alpha(good ? C.green : C.orange, 0.15)).text_color(good ? C.green : C.orange).text_size(10).font_medium()
    .when(Boolean(iconName), (el) => el.child(icon(iconName, 11, good ? C.green : C.orange)))
    .child(div().min_w(0).truncate().child(text));
  const pr = (p) => v_flex().w(PR_CARD_W).flex_none().gap(5).px(10).py(8).rounded(8)
    .bg(alpha(C.green, 0.08)).border_1().border_color(alpha(C.green, 0.5))
    .child(h_flex().gap(6).items_center().child(icon("pr", 13, C.green))
      .child(div().flex_none().text_size(12.5).font_semibold().text_color(t.foreground).child(`#${p.number}`))
      .when(Boolean(p.role), (el) => el.child(div().min_w(0).truncate().text_size(11.5).text_color(t.muted).child(p.role))))
    .child(v_flex().gap(3).items_start()
      .when(Boolean(p.ci), (el) => el.child(tag(p.ci, ok(p.ci), ok(p.ci) ? "tick" : "clock")))
      .when(Boolean(p.review), (el) => el.child(tag(p.review, ok(p.review), null))));
  return v_flex().gap(9)
    .child(h_flex().gap(8).flex_wrap().items_stretch()
      .child(h_flex().flex_none().px(10).rounded(8).items_center().bg(alpha(t.foreground, 0.05)).border_1().border_color(t.border)
        .text_size(12).font_semibold().text_color(t.muted).child(b.base))
      .children(b.prs.map((p) => h_flex().flex_none().gap(8).items_stretch().child(arrow(t)).child(pr(p)))))
    .when(Boolean(b.note), (el) => el.child(div().text_size(11.5).text_color(t.dim).child(b.note)));
}

function compare(t, b) {
  const max = Math.max(1, ...b.rows.map((r) => Math.abs(r.value)));
  const colors = [C.orange, C.teal, C.blue, C.purple, C.pink];
  return v_flex().gap(10).children(b.rows.map((r, i) => h_flex().gap(12).items_center()
    .child(div().w(90).flex_none().truncate().text_size(12.5).font_semibold().text_color(t.foreground).child(r.label))
    .child(div().h(16).flex_none().rounded(4).bg(colors[i % colors.length]).w(Math.max(4, Math.round(280 * Math.abs(r.value) / max))))
    .child(v_flex().min_w(0)
      .child(div().text_size(12.5).font_semibold().text_color(t.foreground).child(String(r.value)))
      .when(Boolean(r.note), (el) => el.child(div().truncate().text_size(11.5).text_color(t.muted).child(r.note))))));
}

// ---------------------------------------------------------------- content blocks
// An image the agent rendered, at a readable size with its caption; a click opens it large.
// The PNGs are drawn at half their pixel size (orch renders at 2x, so text stays sharp).
export function imageSize(b) {
  const d = store.dims.get(b.imageId) ?? { w: 1600, h: 1000 };
  return { w: d.w, h: d.h, nat: Math.round(d.w / 2) };
}

function imageBlock(t, ev, b, n, w, idp, o = {}) {
  const d = imageSize(b);
  const h = Math.round(w * d.h / d.w);
  return stop(v_flex().id(`${idp}-img-${ev.id}-${n}`).flex_none().w(w + 2).rounded(10).overflow_hidden().cursor_pointer()
    .border_1().border_color(t.border).bg(t.background)
    .hover((s) => s.border_color(alpha(t.accent, 0.8)))
    .on_click((_e, cx) => { cx.stop_propagation(); openZoom(ev.id, n); })
    .child(image(imagePath(b.imageId)).w(w).h(h))
    .when(!o.bare, (el) => el.child(h_flex().px(10).py(7).gap(7).items_center().border_t(1).border_color(t.border).bg(t.chrome)
      .child(icon("image", 13, t.muted))
      .child(v_flex().flex_1().min_w(0)
        .child(div().truncate().text_size(12).font_medium().text_color(t.foreground).child(b.caption))
        .when(!o.short, (e) => e.child(div().truncate().text_size(10.5).text_color(t.dim).child(`from ${agentName(ev) ?? orchName(ev)}`))))
      .child(h_flex().flex_none().gap(4).items_center().text_size(11).text_color(t.accent).child(icon("zoom", 13, t.accent)).child(div().child("Enlarge"))))));
}

function bullets(t, b) {
  return v_flex().gap(5).children(b.items.map((d) => h_flex().gap(9).items_start()
    .child(dot(t))
    .child(div().flex_1().min_w(0).text_size(13).line_height("19px").text_color(t.foreground).child(d))));
}

// widths: column shares (normalised here), else the first column is 130 px and the rest share the width.
function table(t, ev, b, w) {
  const k = kindOf(ev.kind);
  const sum = b.widths?.length === b.cols.length ? b.widths.reduce((s, x) => s + x, 0) : 0;
  const px = sum > 0 ? b.widths.map((f) => Math.floor((f / sum) * (w - 2))) : null;
  const cell = (txt, i, head) => div().when(Boolean(px), (el) => el.w(px?.[i] ?? 100).flex_none())
    .when(!px && i === 0, (el) => el.w(130).flex_none()).when(!px && i > 0, (el) => el.flex_1().min_w(0))
    .px(10).py(7).text_size(head ? 11.5 : 12.5).line_height("17px")
    .when(head, (el) => el.font_semibold().text_color(t.muted)).when(!head, (el) => el.text_color(i === 0 ? t.muted : t.foreground))
    .when(b.hi === i, (el) => el.bg(alpha(k.color, 0.09)).when(head, (e) => e.text_color(k.color)))
    .child(txt);
  return v_flex().rounded(9).overflow_hidden().border_1().border_color(t.border)
    .child(h_flex().items_stretch().bg(alpha(t.foreground, 0.04)).border_b(1).border_color(t.border).children(b.cols.map((c, i) => cell(c, i, true))))
    .children(b.rows.map((r, j) => h_flex().items_stretch().when(j > 0, (el) => el.border_t(1).border_color(alpha(t.border, 0.6)))
      .children(r.map((c, i) => cell(c, i, false)))));
}

function code(t, ev, b, idp) {
  const perm = ev.kind === "permission";
  return v_flex().rounded(9).overflow_hidden().border_1().border_color(perm ? alpha(C.yellow, 0.45) : t.border)
    .child(h_flex().px(12).py(6).gap(8).items_center().bg(alpha(t.foreground, 0.05))
      .child(icon("terminal", 13, t.muted)).child(div().text_size(11).text_color(t.muted).child(b.lang ?? "code"))
      .child(div().flex_1())
      .child(button(t, `${idp}-copy-${ev.id}-${b.text.length}`, "Copy", () => copyText(b.text), { h: 22, px: 7, size: 11 })))
    .child(v_flex().px(14).py(11).gap(2).bg("#0e1014").children(b.text.split("\n").slice(0, 60).map((line) => div()
      .font_family(MONO).text_size(12.5).line_height("19px").text_color(line.trim().startsWith("#") ? t.dim : "#e6e6e6")
      .child(line.replace(/ {2}/g, "  ") || " "))));
}

function diff(t, b) {
  const max = Math.max(1, ...b.files.map((f) => f.added + f.removed));
  return v_flex().gap(4)
    .child(div().text_size(12).text_color(t.muted).child(b.total))
    .children(b.files.map((f) => h_flex().gap(10).items_center()
      .child(div().flex_1().min_w(0).truncate().font_family(MONO).text_size(11.5).text_color(t.foreground).child(f.path))
      .child(div().w(38).flex_none().text_size(11.5).text_color(C.green).child(`+${f.added}`))
      .child(div().w(30).flex_none().text_size(11.5).text_color(red(t)).child(`−${f.removed}`))
      .child(h_flex().w(80).flex_none().h(6).rounded(3).overflow_hidden().bg(alpha(t.foreground, 0.06))
        .child(div().h_full().bg(C.green).w(Math.round(80 * f.added / max)))
        .child(div().h_full().bg(red(t)).w(Math.round(80 * f.removed / max))))));
}

// Option cards with their consequence. pick: { selected, onPick } (Triage), else a click answers.
function optionCards(t, ev, items, idp, pick) {
  const k = kindOf(ev.kind);
  return v_flex().gap(7).children(items.map((op, n) => {
    const sel = pick ? pick.selected === op.key : Boolean(op.rec);
    const c = op.tone === "red" ? red(t) : k.color;
    const busy = isPending(`${ev.id}:${op.key}`);
    return stop(h_flex().id(`${idp}-oc-${ev.id}-${op.key}`).flex_none().px(14).py(10).gap(14).items_center().rounded(10).cursor_pointer()
      .bg(sel ? alpha(c, 0.1) : alpha(t.foreground, 0.03)).border_1().border_color(sel ? alpha(c, 0.7) : t.border)
      .hover((s) => s.bg(alpha(c, 0.15)))
      .on_click((_e, cx) => { cx.stop_propagation(); if (pick) pick.onPick(op.key, cx); else if (!pendingFor(ev.id)) doAction(ev, op); })
      .when(Boolean(pick), (el) => el.child(h_flex().size(18).flex_none().rounded(9).border_2().border_color(sel ? c : t.dim).items_center().justify_center()
        .when(sel, (r) => r.child(div().size(8).rounded(4).bg(c)))))
      .child(v_flex().w(190).flex_none().gap(2)
        .child(div().text_size(13).font_semibold().text_color(t.foreground).child(op.label))
        .when(Boolean(pick), (el) => el.child(div().text_size(10.5).text_color(t.dim).child(`key ${n + 1}`))))
      .child(div().flex_1().min_w(0).text_size(12).line_height("17px").text_color(t.muted).child(op.detail ?? ""))
      .when(busy, (r) => r.child(icon("spinner", 14, c).spin(900)))
      .when(Boolean(op.rec) && !busy, (r) => r.child(chip(t, ev.agentId ? "agent's pick" : "orchestrator's pick", k.color, { icon: "sparkle", h: 21, size: 10.5 }))));
  }));
}

function linkChips(t, ev, b, idp) {
  return h_flex().gap(6).flex_wrap()
    .children(b.items.map((l, i) => stop(h_flex().id(`${idp}-l-${ev.id}-${i}`).flex_none().h(28).px(10).gap(6).items_center().rounded(7).cursor_pointer()
      .bg(alpha(t.foreground, 0.035)).border_1().border_color(t.border).hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => { cx.stop_propagation(); openUrl(l.url); })
      .child(div().text_size(10.5).font_semibold().text_color(t.dim).child(String(l.kind || "link").toUpperCase()))
      .child(div().text_size(12).text_color(t.accent).child(l.label))
      .child(icon("link", 11, t.dim)))));
}

// ---------------------------------------------------------------- review pieces
const TRY = { preview: ["globe", C.teal], api: ["terminal", C.orange], local: ["monitor", C.blue], arch: ["layers", C.purple], pr: ["pr", C.green] };
const tryKind = (l) => {
  const k = String(l.kind ?? "").toLowerCase();
  if (TRY[k]) return k;
  if (/pull|github\.com\/.+\/pull/.test(`${k} ${l.url}`)) return "pr";
  if (/127\.0\.0\.1|localhost/.test(l.url)) return "local";
  return "preview";
};

// A review's links as "Try it" tiles, two to a row; the first is the loudest.
function tryIt(t, ev, b, w, idp) {
  const tw = Math.floor((w - 10) / 2);
  const tile = (x, i) => {
    const [ic, c] = TRY[tryKind(x)] ?? ["link", t.accent];
    const main = i === 0;
    return stop(h_flex().id(`${idp}-try-${ev.id}-${i}`).flex_none().w(tw).px(12).py(10).gap(11).items_center().rounded(10).cursor_pointer()
      .bg(alpha(c, main ? 0.14 : 0.07)).border_1().border_color(alpha(c, main ? 0.75 : 0.4))
      .hover((s) => s.bg(alpha(c, 0.2)))
      .on_click((_e, cx) => { cx.stop_propagation(); openUrl(x.url); })
      .child(h_flex().size(32).flex_none().rounded(8).bg(alpha(c, 0.22)).items_center().justify_center().child(icon(ic, 17, c)))
      .child(v_flex().flex_1().min_w(0).gap(2)
        .child(div().text_size(12.5).font_semibold().text_color(t.foreground).child(x.label))
        .child(div().truncate().text_size(11.5).text_color(c).child(x.url)))
      .child(icon("arrow-right", 15, c)));
  };
  const rows = [];
  for (let i = 0; i < b.items.length; i += 2) rows.push(b.items.slice(i, i + 2));
  return v_flex().gap(10).children(rows.map((r, j) => h_flex().gap(10).items_stretch().children(r.map((x, k) => tile(x, j * 2 + k)))));
}

// "How to check it yourself": the review's bullets as steps the person ticks. The ticks are the person's alone.
function checklist(t, ev, b, idp) {
  const ticks = S("ticks", {})[ev.id] ?? [];
  const toggle = (n) => set("ticks", { ...S("ticks", {}), [ev.id]: ticks.includes(n) ? ticks.filter((x) => x !== n) : [...ticks, n] });
  return v_flex().gap(4)
    .children(b.items.map((s, n) => {
      const on = ticks.includes(n);
      return stop(h_flex().id(`${idp}-ck-${ev.id}-${n}`).px(10).py(7).gap(10).items_start().rounded(8).cursor_pointer()
        .bg(on ? alpha(C.green, 0.07) : alpha(t.foreground, 0.03)).hover((st) => st.bg(t.hover))
        .on_click((_e, cx) => { cx.stop_propagation(); toggle(n); })
        .child(h_flex().size(17).mt(1).flex_none().rounded(4).border_1().items_center().justify_center()
          .border_color(on ? C.green : t.dim).bg(on ? C.green : "#00000000")
          .when(on, (el) => el.child(icon("tick", 12, "#ffffff"))))
        .child(div().w(16).flex_none().text_size(12.5).font_semibold().text_color(t.dim).child(`${n + 1}.`))
        .child(div().flex_1().min_w(0).text_size(13).line_height("19px").text_color(on ? t.muted : t.foreground).child(s)));
    }))
    .child(div().pt(2).pl(10).text_size(11.5).text_color(t.dim).child(`${ticks.length} of ${b.items.length} checked · your ticks are only for you`));
}

// ---------------------------------------------------------------- one block
export function block(view, t, ev, b, o) {
  const idp = o.idp;
  const w = o.width;
  const imgs = imagesOf(ev);
  const at = ev.blocks.indexOf(b);
  const titled = (el) => (b.title ? section(t, b.title, el, b.tone === "red" ? red(t) : undefined) : el);
  switch (b.type) {
    case "text": return titled(md(t, `${idp}-md-${ev.id}-${at}`, b.text, b.tone === "red" ? { color: t.foreground } : {}));
    case "bullets": return titled(bullets(t, b));
    case "image": {
      const d = imageSize(b);
      // A tall image keeps at most 320 px of height in the flow; Enlarge shows it whole.
      return imageBlock(t, ev, b, imgs.indexOf(b), Math.max(120, Math.min(w - 2, d.nat, Math.round(320 * d.w / d.h))), idp);
    }
    case "table": return titled(table(t, ev, b, w));
    case "code": return titled(code(t, ev, b, idp));
    case "diff_summary": return titled(diff(t, b));
    case "options": return section(t, "Options", optionCards(t, ev, b.items, idp, o.triage));
    case "links": return section(t, "Links", linkChips(t, ev, b, idp));
    case "pr_stack": return panelBox(t).gap(10).child(label(t, b.title ?? "Stack")).child(prStack(t, b));
    case "timeline": return panelBox(t).gap(10).child(label(t, b.title ?? "Timeline")).child(timeline(t, b.steps));
    case "compare": return panelBox(t).gap(10).child(label(t, b.title ?? "Compare")).child(compare(t, b));
    default: return null;
  }
}

// ---------------------------------------------------------------- small badges on a card
function badges(t, ev) {
  const n = ev.asks?.length ?? ev.asks ?? 0;
  const imgs = ev.images ?? imagesOf(ev).length;
  const list = [
    ev.pings > 0 ? chip(t, "Telegram", C.blue, { icon: "send" }) : null,
    isStale(ev) ? chip(t, ev.staleRemoveAt ? `stale · removes ${until(ev.staleRemoveAt)}` : "stale", C.yellow, { icon: "hourglass" }) : null,
    imgs ? chip(t, imgs === 1 ? "1 image" : `${imgs} images`, t.muted, { icon: "image" }) : null,
    n ? chip(t, String(n), C.purple, { icon: "message" }) : null,
    ev.state === "answered" ? chip(t, "answered", C.green, { icon: "tick" }) : null,
    isHandedBack(ev) ? chip(t, `with ${ev.heldBy ?? "the agent"}`, C.purple, { icon: "arrow-left" }) : null,
    pendingFor(ev.id) ? chip(t, "sending", t.accent, { icon: "clock" }) : null,
    S("opened", {})[ev.id] ? chip(t, "opened in plan review", C.teal, { icon: "plan" }) : null,
  ].filter(Boolean);
  return list.length ? h_flex().gap(5).flex_wrap().children(list) : null;
}

// The action buttons of an event; the recommended one first, so the loud button is the left one.
function actionButtons(t, ev, idp, h) {
  const k = kindOf(ev.kind);
  const busyAny = pendingFor(ev.id);
  return [...actionsOf(ev)].sort((x, y) => (y.rec ? 1 : 0) - (x.rec ? 1 : 0)).map((a) => {
    const c = a.tone === "red" ? red(t) : k.color;
    const ic = a.icon ?? (a.comment ? "pen" : a.tone === "red" ? "ban" : a.rec ? k.icon : null);
    const pending = isPending(`${ev.id}:${a.key}`) || (busyAny && !a.open);
    return button(t, `${idp}-act-${ev.id}-${a.key}`, a.short ?? a.label, () => doAction(ev, a),
      a.rec ? { kind: "solid", color: c, fg: c === C.yellow ? "#1c1a14" : undefined, h, px: 13, icon: ic, pending }
        : { kind: "outline", h, px: 12, icon: ic, fg: a.tone === "red" ? c : undefined, border: a.tone === "red" ? alpha(c, 0.6) : undefined, pending });
  });
}

// ---------------------------------------------------------------- plans (reviewed in agent-plan-review, not here)
const PLAN_TYPE = { implementation: { label: "Implementation plan", icon: "code" }, research: { label: "Research plan", icon: "flask" } };
// What the event says about its plan: a `plan` object or flat fields (reviewId, version, planType).
export const planOf = (ev) => ({ type: ev.plan?.type ?? ev.planType ?? null, version: ev.plan?.version ?? ev.version ?? null, reviewId: ev.plan?.reviewId ?? ev.reviewId ?? null });

export function planFacts(t, ev) {
  const p = planOf(ev);
  const ty = PLAN_TYPE[p.type];
  return h_flex().flex_none().gap(10).items_center()
    .child(chip(t, ty?.label ?? "Plan", C.teal, { icon: ty?.icon ?? "plan", h: 20 }))
    .when(p.version != null, (el) => el.child(div().text_size(12).font_semibold().text_color(t.foreground).child(`v${p.version}`)))
    .child(div().text_size(11.5).text_color(C.teal).child("waits for you"));
}

const openPlanButton = (t, ev, id, h) => button(t, id, "Open in plan review", () => openPlan(ev), { kind: "solid", color: C.teal, h, px: h > 28 ? 15 : 13, icon: "plan" });

function planPanel(t, ev) {
  const p = planOf(ev);
  const ty = PLAN_TYPE[p.type];
  return v_flex().p(16).gap(13).rounded(10).bg(alpha(C.teal, 0.06)).border_1().border_color(alpha(C.teal, 0.45))
    .child(h_flex().gap(12).items_center()
      .child(h_flex().size(38).flex_none().rounded(9).bg(alpha(C.teal, 0.2)).items_center().justify_center().child(icon(ty?.icon ?? "plan", 19, C.teal)))
      .child(v_flex().flex_1().min_w(0).gap(5)
        .child(div().text_size(14).font_semibold().text_color(t.foreground).child(`${ty?.label ?? "Plan"}${p.version != null ? ` · version ${p.version}` : ""}`))
        .when(Boolean(p.reviewId), (el) => el.child(div().text_size(11.5).text_color(t.dim).child(`review ${p.reviewId}`)))))
    .child(div().text_size(14).line_height("21px").text_color(t.foreground).child(ev.line))
    .child(h_flex().gap(7).items_start()
      .child(div().pt(1).child(icon("info", 13, t.dim)))
      .child(div().flex_1().min_w(0).text_size(11.5).line_height("16px").text_color(t.dim)
        .child("Open in plan review shows the plan here, in place of the chat, in Herdr's plan-review mod. You comment and decide there; then this item leaves the queue and the agent goes on.")));
}

function planShort(t, ev, idp, fullBtn) {
  return v_flex().gap(10).pt(2)
    .child(h_flex().gap(8).items_center().flex_wrap().child(planFacts(t, ev)))
    .child(div().text_size(12).line_height("17px").text_color(t.muted).child(ev.line))
    .child(h_flex().child(openPlanButton(t, ev, `${idp}-open-${ev.id}`, 27)))
    .child(h_flex().gap(6).items_center()
      .child(button(t, `${idp}-snooze-${ev.id}`, "Snooze 1h", () => snooze(ev), { h: 26, size: 11.5, icon: "snooze", pending: isPending(`${ev.id}:snooze`) }))
      .child(div().flex_1())
      .child(fullBtn));
}

// ---------------------------------------------------------------- your own answer
// Free text next to the options: "Answer" closes the item as an answer does; "Answer & keep open" hands
// it back to the agent, as work to do before it asks again. A permission takes words only as a reason
// to deny. Each place (o.slot: card, full, triage) has its own input, which empties when it moves to another item.
const takesFree = (ev) => !["plan_review", "fyi"].includes(ev.kind) && ["open", "stale", "snoozed", "handed_back"].includes(ev.state)
  && !(ev.kind === "permission" && ev.state === "handed_back");

export function freeAnswer(view, t, ev, idp, o = {}) {
  const slot = o.slot ?? "card";
  const input = view.freeInputs?.[slot];
  if (!input || !takesFree(ev)) return null;
  view.freeFor ??= {};
  if (view.freeFor[slot] !== ev.id) { view.freeFor[slot] = ev.id; input.set_value(""); }
  const fill = S("freeFill", null);
  if (fill && fill.id === ev.id && fill.ts !== view.seenFreeFill) { view.seenFreeFill = fill.ts; input.set_value(fill.text); }
  const perm = ev.kind === "permission";
  const k = kindOf(ev.kind);
  const send = (keepOpen) => {
    const text = input.value().trim();
    if (!text || pendingFor(ev.id)) return;
    input.set_value("");
    if (perm) denyWith(ev, text); else answerFree(ev, text, keepOpen);
    o.onSent?.();
  };
  view.freeSends[slot] = () => send(false);
  const go = S("freeGo", null);
  if (go && go.id === ev.id && go.ts !== view.seenFreeGo) { view.seenFreeGo = go.ts; send(go.keep); }
  const who = agentName(ev) ?? orchName(ev);
  const field = stop(div().flex_1().min_w(0).child(Input.new(input).h(32).px(10).rounded(7).border_1()
    .border_color(t.border).bg(t.background).text_size(12.5).text_color(t.foreground)));
  const answerBtn = button(t, `${idp}-free-${ev.id}`, perm ? "Deny" : "Answer", () => send(false),
    { kind: "solid", color: perm ? red(t) : k.color, fg: k.color === C.yellow && !perm ? "#1c1a14" : undefined, h: 32, px: 13, icon: perm ? "ban" : "send", pending: isPending(`${ev.id}:${perm ? "deny" : "free"}`) });
  const keepBtn = perm ? null : button(t, `${idp}-freekeep-${ev.id}`, "Answer & keep open", () => send(true),
    { kind: "outline", h: 32, px: 12, icon: "arrow-left", fg: C.purple, border: alpha(C.purple, 0.6), pending: isPending(`${ev.id}:freekeep`) });
  const head = h_flex().gap(7).items_center()
    .child(icon(perm ? "ban" : "pen", 13, perm ? red(t) : t.muted))
    .child(div().text_size(12.5).font_semibold().text_color(t.foreground).child(perm ? "Deny with reason" : "Your own answer…"))
    .child(div().min_w(0).truncate().text_size(11).text_color(t.dim).child(perm ? `${who} does not run it and reads your reason` : `goes to ${who} in your words`));
  const why = perm ? null : div().text_size(11).line_height("15px").text_color(t.dim)
    .child("Answer closes the item. Answer & keep open hands it back: it leaves Waiting on me until it is asked again.");
  if (o.stack) {
    return v_flex().gap(7).child(head).child(h_flex().child(field))
      .child(h_flex().gap(6).items_center().child(answerBtn).when(Boolean(keepBtn), (el) => el.child(keepBtn)))
      .when(Boolean(why), (el) => el.child(why));
  }
  return v_flex().gap(8).p(12).rounded(10).bg(alpha(t.foreground, 0.03)).border_1().border_color(t.border)
    .child(head)
    .child(h_flex().gap(6).items_center().child(field).child(answerBtn).when(Boolean(keepBtn), (el) => el.child(keepBtn)))
    .when(Boolean(why), (el) => el.child(why));
}

// What a handed-back item says in place of its buttons.
function handedBackNote(t, ev, size = 12) {
  return h_flex().gap(8).items_start().p(10).rounded(8).bg(alpha(C.purple, 0.1)).border_1().border_color(alpha(C.purple, 0.45))
    .child(div().pt(1).child(icon("arrow-left", 14, C.purple)))
    .child(div().flex_1().min_w(0).text_size(size).line_height("17px").text_color(t.foreground)
      .child(`Handed back to ${ev.heldBy ?? "the agent"}. It does not wait on you now; it comes back here when they ask again. You can still answer.`));
}

// ---------------------------------------------------------------- level 1: the short context
function shortContext(view, t, ev, idp) {
  const k = kindOf(ev.kind);
  const img = imagesOf(ev)[0];
  const cmd = ev.blocks.find((b) => b.type === "code");
  const opts = ev.blocks.find((b) => b.type === "options");
  const firstLink = ev.kind === "review" ? ev.blocks.find((b) => b.type === "links")?.items?.[0] : null;
  const fullBtn = button(t, `${idp}-full-${ev.id}`, "Full context", () => openFull(ev.id), { kind: "outline", h: 26, icon: "expand", size: 11.5, border: alpha(t.accent, 0.6), fg: t.accent });
  if (ev.kind === "plan_review") return planShort(t, ev, idp, fullBtn);
  let actions;
  if (isHandedBack(ev)) {
    actions = handedBackNote(t, ev);
  } else if (ev.state === "answered") {
    actions = h_flex().gap(8).items_center().p(8).rounded(7).bg(alpha(C.green, 0.12))
      .child(icon("check", 14, C.green)).child(div().text_size(12).text_color(t.foreground).child("Answered; it reaches the agent at its next stop."));
  } else if (isStale(ev)) {
    actions = h_flex().gap(6).items_center()
      .child(button(t, `${idp}-remove-${ev.id}`, "Remove now", () => removeNow(ev), { kind: "outline", h: 26, size: 11.5, pending: isPending(`${ev.id}:remove`) }))
      .child(button(t, `${idp}-keep-${ev.id}`, "Keep", () => keep(ev), { kind: "outline", h: 26, size: 11.5, pending: isPending(`${ev.id}:keep`) }));
  } else if (opts) {
    actions = v_flex().gap(5).children(opts.items.map((op) => {
      const busy = isPending(`${ev.id}:${op.key}`);
      return stop(h_flex().id(`${idp}-opt-${ev.id}-${op.key}`).flex_none()
        .px(10).py(7).gap(8).items_center().rounded(7).cursor_pointer()
        .bg(op.rec ? alpha(k.color, 0.1) : alpha(t.foreground, 0.03)).border_1().border_color(op.rec ? alpha(k.color, 0.55) : t.border)
        .hover((s) => s.bg(alpha(k.color, 0.16)))
        .on_click((_e, cx) => { cx.stop_propagation(); if (!pendingFor(ev.id)) doAction(ev, { ...op, verb: "answer", args: [op.key] }); })
        .child(div().flex_1().min_w(0).truncate().text_size(12.5).font_medium().text_color(t.foreground).child(op.label))
        .when(busy, (r) => r.child(icon("spinner", 13, k.color).spin(900)))
        .when(Boolean(op.rec) && !busy, (r) => r.child(chip(t, ev.agentId ? "agent's pick" : "orchestrator's pick", k.color, { icon: "sparkle", size: 10 }))));
    }));
  } else {
    actions = h_flex().gap(6).flex_wrap().children(actionButtons(t, ev, idp, 27));
  }
  return v_flex().gap(10).pt(2)
    .child(div().text_size(12).line_height("17px").text_color(t.muted).child(ev.line))
    .when(isStale(ev), (el) => el.child(div().text_size(12).line_height("17px").text_color(C.yellow).child(ev.staleRemoveAt ? `Removed ${until(ev.staleRemoveAt)} unless you keep it.` : "Stale: it goes soon unless you keep it.")))
    .when(Boolean(cmd) && ev.kind !== "review", (el) => el.child(h_flex().px(9).py(6).gap(7).items_center().rounded(7).bg("#0e1014").border_1().border_color(alpha(C.yellow, 0.4))
      .child(div().text_size(11).text_color(C.yellow).child("$"))
      .child(div().flex_1().min_w(0).truncate().font_family(MONO).text_size(11.5).text_color("#e6e6e6").child(cmd.text.split("\n")[0].replace(/\\$/, "…")))))
    .when(Boolean(firstLink), (el) => el.child(stop(h_flex().id(`${idp}-try1-${ev.id}`).px(9).py(6).gap(7).items_center().rounded(7).cursor_pointer()
      .bg(alpha(C.teal, 0.1)).border_1().border_color(alpha(C.teal, 0.5)).hover((s) => s.bg(alpha(C.teal, 0.18)))
      .on_click((_e, cx) => { cx.stop_propagation(); openUrl(firstLink.url); })
      .child(icon(TRY[tryKind(firstLink)]?.[0] ?? "link", 13, C.teal))
      .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(C.teal).child(firstLink.url)))))
    .when(Boolean(img), (el) => el.child(imageBlock(t, ev, img, 0, 276, idp, { short: true })))
    .child(actions)
    .when(Boolean(view.freeInputs) && takesFree(ev), (el) => el.child(freeAnswer(view, t, ev, idp, { stack: true })))
    .child(h_flex().gap(6).items_center()
      .when(ev.state !== "answered" && !isStale(ev) && !isHandedBack(ev), (el) => el.child(button(t, `${idp}-snooze-${ev.id}`, "Snooze 1h", () => snooze(ev), { h: 26, size: 11.5, icon: "snooze", pending: isPending(`${ev.id}:snooze`) })))
      .child(div().flex_1())
      .child(fullBtn));
}

// ---------------------------------------------------------------- a card
// opts: { open (level 1 expanded), showOrch, idp, selected, onClick }
export function card(view, t, ev, opts = {}) {
  const pc = PRIO[ev.priority].color;
  const hi = ev.priority === 1;
  const low = ev.priority === 3;
  const o = orchById(ev.orchestratorId);
  const idp = opts.idp ?? "c";
  const on = opts.open || opts.selected;
  const b = badges(t, ev);
  const k = kindOf(ev.kind);
  const fill = hi ? alpha(red(t), 0.09) : alpha(t.foreground, 0.035);
  return v_flex().id(`${idp}-card-${ev.id}`).flex_none().rounded(10).overflow_hidden()
    .bg(fill).border_1().border_color(on ? alpha(pc, 0.8) : hi ? alpha(red(t), 0.35) : t.border)
    .when((isStale(ev) || isHandedBack(ev)) && !on, (el) => el.opacity(0.6))
    .child(h_flex().items_stretch()
      .child(div().w(hi ? 4 : 3).flex_none().bg(low ? alpha(pc, 0.6) : pc))
      .child(v_flex().flex_1().min_w(0)
        .child(stop(h_flex().id(`${idp}-head-${ev.id}`).px(12).py(10).gap(11).items_start().cursor_pointer()
          .hover((s) => s.bg(alpha(t.foreground, 0.04)))
          .on_click((_e, cx) => { cx.stop_propagation(); (opts.onClick ?? openItem)(ev.id); })
          .child(div().id(`${idp}-kt-${ev.id}`).child(kindTile(ev, 30)).tooltip(k.label))
          .child(v_flex().flex_1().min_w(0).gap(4)
            .child(div().text_size(13).line_height("18px").max_h(36).overflow_hidden().font_semibold().text_color(low ? t.muted : t.foreground).child(ev.title))
            .child(h_flex().gap(5).items_center().text_size(11.5).text_color(t.dim)
              .when(Boolean(opts.showOrch) && Boolean(o), (el) => el.child(badge(o, 15)))
              .child(div().flex_none().text_color(k.color).font_medium().child(k.label))
              .child(div().flex_none().child("·"))
              .child(div().min_w(0).truncate().child(agentName(ev) ?? orchName(ev)))
              .child(div().flex_none().child("·"))
              .child(div().flex_none().text_color(hi ? red(t) : t.dim).when(hi, (el) => el.font_semibold()).child(ago(ev.createdAt)))
              .when(Boolean(ev.orchestratorClosed), (el) => el.child(closedNote(ev))))
            .when(Boolean(b), (el) => el.child(b)))
          .child(div().pt(2).child(icon(opts.open ? "chevron-down" : "chevron-right", 14, t.dim)))))
        .when(Boolean(opts.open), (el) => el.child(div().px(12).pb(12).pl(53).child(shortContext(view, t, ev, idp))))));
}

// ---------------------------------------------------------------- Ask
function message(t, ev, m) {
  const o = orchById(ev.orchestratorId);
  const mine = isPerson(board(), m.from);
  const w = mine ? { c: C.pink, l: personAvatar(board()), n: "you" }
    : m.from === "orchestrator" ? { c: o ? alpha(C.teal, 1) : C.grey, l: (o?.name ?? "O")[0].toUpperCase(), n: `${o?.name ?? "orchestrator"} · orchestrator` }
      : { c: C.purple, l: "A", n: agentName(ev) ?? "agent" };
  return h_flex().gap(9).items_start().px(10).py(8).rounded(9).bg(mine ? alpha(C.pink, 0.07) : alpha(t.foreground, 0.035))
    .child(h_flex().size(22).flex_none().rounded(11).bg(w.c).items_center().justify_center().text_size(w.l.length > 1 ? 8.5 : 10.5).font_bold().text_color("#ffffff").child(w.l))
    .child(v_flex().flex_1().min_w(0).gap(2)
      .child(h_flex().gap(6).child(div().text_size(11).font_semibold().text_color(t.muted).child(w.n)).child(div().text_size(10.5).text_color(t.dim).child(ago(m.at))))
      .child(div().text_size(12.5).line_height("18px").text_color(t.foreground).child(m.text)));
}

export function askThread(view, t, ev, o = {}) {
  const msgs = ev.asks ?? [];
  const waitingReply = msgs.length > 0 && isPerson(board(), msgs[msgs.length - 1].from);
  return v_flex().gap(8)
    .child(h_flex().gap(8).items_center()
      .child(icon("message", 14, C.purple))
      .child(div().text_size(13).font_semibold().text_color(t.foreground).child(msgs.length ? `Ask · ${msgs.length}` : "Ask"))
      .child(div().flex_1())
      .child(div().text_size(11).text_color(t.dim).child("asking does not answer or close the item")))
    .when(msgs.length === 0, (el) => el.child(div().py(4).text_size(12).text_color(t.dim).child(`No questions yet. Ask ${agentName(ev) ?? "the orchestrator"} for more context.`)))
    .children(msgs.map((m) => message(t, ev, m)))
    .when(waitingReply, (el) => el.child(h_flex().gap(5).pl(10).items_center().text_size(11.5).text_color(t.dim)
      .child(div().child(`${agentName(ev) ?? orchName(ev)} gets it at its next stop`))
      .child(div().w(18).frames(["·", "··", "···"], 400))))
    .when(!o.noInput, (el) => el.child(askComposer(view, t, ev, o)));
}

// The Ask composer. Ask goes to the event's agent, or to its orchestrator when no agent raised it.
// "Hand back" on the composer: the question is work first, not a decision yet, so the item leaves
// Waiting on me until its agent or orchestrator asks again.
const canHandBack = (ev) => !["permission", "plan_review", "fyi"].includes(ev.kind) && ["open", "stale", "snoozed"].includes(ev.state);

export function askComposer(view, t, ev, o = {}) {
  const back = canHandBack(ev) && Boolean(S("handBack", false));
  const send = () => { const text = view.askInput.value().trim(); if (!text) return; view.askInput.set_value(""); ask(ev, text, back); if (back) set("handBack", false); };
  view.askSend = send;
  const to = agentName(ev) ? `agent · ${agentName(ev)}` : `orchestrator · ${orchName(ev)}`;
  const toChip = h_flex().flex_none().h(28).px(9).items_center().rounded(6).bg(t.background).border_1().border_color(t.border)
    .text_size(11).text_color(t.muted).child(div().truncate().child(`to ${to}`));
  const input = h_flex().flex_1().min_w(0).gap(6).items_center()
    .child(stop(div().flex_1().min_w(0).child(Input.new(view.askInput).h(32).px(10).rounded(7).border_1()
      .border_color(t.border).bg(t.background).text_size(12.5).text_color(t.foreground))))
    .child(button(t, `ask-send-${ev.id}`, back ? "Ask & hand back" : "Ask", () => send(), { kind: "solid", color: C.purple, h: 32, px: 14, icon: back ? "arrow-left" : "message", pending: isPending(`${ev.id}:ask`) }));
  const toggle = canHandBack(ev) ? stop(h_flex().id(`ask-hb-${ev.id}`).flex_none().h(28).px(8).gap(6).items_center().rounded(6).cursor_pointer()
    .bg(back ? alpha(C.purple, 0.14) : "#00000000").border_1().border_color(back ? alpha(C.purple, 0.7) : t.border)
    .hover((st) => st.bg(t.hover))
    .on_click((_e, cx) => { cx.stop_propagation(); set("handBack", !back); })
    .child(h_flex().size(14).flex_none().rounded(3).border_1().items_center().justify_center()
      .border_color(back ? C.purple : t.dim).bg(back ? C.purple : "#00000000")
      .when(back, (el) => el.child(icon("tick", 10, "#ffffff"))))
    .child(div().text_size(11).text_color(back ? t.foreground : t.muted).child("Hand back: needs work first")))
    .tooltip("Not your decision yet: the item leaves Waiting on me until it is asked again") : null;
  if (o.stack) return v_flex().gap(8).child(h_flex().gap(6).flex_wrap().child(toChip).when(Boolean(toggle), (el) => el.child(toggle))).child(input);
  return h_flex().gap(10).items_center().child(label(t, "Ask")).child(toChip).when(Boolean(toggle), (el) => el.child(toggle)).child(input);
}

export const askBox = (view, t, ev, o = {}) => v_flex().p(14).rounded(10).bg(t.background).border_1().border_color(t.border).child(askThread(view, t, ev, o));

// ---------------------------------------------------------------- level 2: the full context
function commentBox(view, t, ev) {
  const c = S("comment", null);
  if (!c || c.id !== ev.id || !view.commentInput) return null;
  const k = kindOf(ev.kind);
  const action = actionsOf(ev).find((a) => a.key === c.key);
  const send = () => { const text = view.commentInput.value().trim(); if (!text || !action) return; view.commentInput.set_value(""); doAction(ev, action, text); };
  view.commentSend = send;
  return v_flex().p(12).gap(9).rounded(10).bg(alpha(k.color, 0.07)).border_1().border_color(alpha(k.color, 0.6))
    .child(h_flex().gap(8).items_center()
      .child(icon("pen", 14, k.color))
      .child(div().text_size(13).font_semibold().text_color(t.foreground).child(c.label))
      .child(div().text_size(11.5).text_color(t.dim).child(`goes to ${agentName(ev) ?? orchName(ev)} with your words`)))
    .child(h_flex().gap(6).items_center()
      .child(stop(div().flex_1().min_w(0).child(Input.new(view.commentInput).h(34).px(10).rounded(7).border_1()
        .border_color(alpha(k.color, 0.6)).bg(t.background).text_size(12.5).text_color(t.foreground))))
      .child(button(t, "cmt-send", "Send", () => send(), { kind: "solid", color: k.color, h: 34, px: 14, icon: "send", pending: isPending(`${ev.id}:${c.key}`) }))
      .child(button(t, "cmt-cancel", "Cancel", () => closeComment(), { kind: "outline", h: 34 })));
}

function header(t, ev) {
  const o = orchById(ev.orchestratorId);
  return v_flex().gap(10)
    .child(h_flex().gap(6).items_center()
      .child(kindChip(t, ev, { h: 22, size: 11 }))
      .child(prioChip(t, ev.priority, { h: 22, size: 11 }))
      .child(div().flex_1())
      .when(ev.pings > 0, (el) => el.child(chip(t, ev.pings === 1 ? "pinged on Telegram" : `pinged on Telegram ${ev.pings}×`, C.blue, { icon: "send", h: 22, size: 11 })))
      .when(isStale(ev), (el) => el.child(chip(t, ev.staleRemoveAt ? `stale · removes ${until(ev.staleRemoveAt)}` : "stale", C.yellow, { icon: "hourglass", h: 22, size: 11 }))))
    .child(div().text_size(21).line_height("27px").font_semibold().text_color(t.foreground).child(ev.title))
    .child(h_flex().gap(7).items_center().text_size(12.5)
      .child(badge(o, 18)).child(div().font_medium().text_color(t.foreground).child(o?.name ?? orchName(ev)))
      .child(div().text_color(t.dim).child("›"))
      .child(div().text_color(t.muted).child(agentName(ev) ?? "the orchestrator itself"))
      .child(div().text_color(t.dim).child("·"))
      .child(div().text_color(ev.priority === 1 ? red(t) : t.dim).child(`waiting ${ago(ev.createdAt)}`))
      .when(Boolean(ev.orchestratorClosed), (el) => el.child(closedNote(ev))));
}

function actionRow(view, t, ev, idp, review) {
  const o = orchById(ev.orchestratorId);
  if (isHandedBack(ev)) return handedBackNote(t, ev, 12.5);
  if (ev.state === "answered") {
    const a = ev.answer;
    const what = a ? [a.option, a.action !== "option" && a.action !== "text" ? a.action : null, a.text].filter(Boolean).join(" · ") : "";
    return h_flex().gap(8).items_center().p(10).rounded(8).bg(alpha(C.green, 0.12)).border_1().border_color(alpha(C.green, 0.45))
      .child(icon("check", 15, C.green)).child(div().flex_1().min_w(0).text_size(12.5).text_color(t.foreground).child(`Answered${what ? `: ${what}` : ""}. It reaches ${agentName(ev) ?? o?.name ?? "the orchestrator"} at its next stop; then the item leaves the queue.`));
  }
  const plan = ev.kind === "plan_review";
  return h_flex().gap(8).items_center().flex_wrap()
    .when(isStale(ev), (el) => el
      .child(button(t, `${idp}-remove`, "Remove now", () => removeNow(ev), { kind: "solid", color: C.yellow, fg: "#1c1a14", h: 32, px: 14, icon: "x", pending: isPending(`${ev.id}:remove`) }))
      .child(button(t, `${idp}-keep`, "Keep it", () => keep(ev), { kind: "outline", h: 32, px: 14, pending: isPending(`${ev.id}:keep`) })))
    .children(isStale(ev) ? [] : plan ? [openPlanButton(t, ev, `${idp}-open`, 32)] : actionButtons(t, ev, idp, 32))
    .when(review || plan, (el) => el.child(button(t, `${idp}-askbtn`, "Ask", () => view.askInput?.focus(), { kind: "outline", h: 32, icon: "message", fg: C.purple, border: alpha(C.purple, 0.6) })))
    .when(!isStale(ev), (el) => el.child(button(t, `${idp}-snooze`, "Snooze 1h", () => snooze(ev), { h: 32, icon: "snooze", pending: isPending(`${ev.id}:snooze`) })))
    .child(div().flex_1())
    .when(Boolean(o), (el) => el.child(button(t, `${idp}-chat`, `${o.name} chat`, () => showOrch(o.id), { kind: "outline", h: 32, icon: "chat" })))
    .when(Boolean(ev.agentId), (el) => el.child(button(t, `${idp}-agent`, "Agent session", () => openAgent(ev.agentId), { kind: "outline", h: 32, icon: "terminal" })));
}

// The review layout: a results report built from the blocks orch requires of a review (text, links,
// bullets, image or table) and any others it carries.
function reviewBody(view, t, ev, o) {
  const w = o.width;
  const of = (type) => ev.blocks.filter((b) => b.type === type);
  const blk = (b) => (b ? block(view, t, ev, b, o) : null);
  const [summary, ...texts] = of("text");
  const imgs = imagesOf(ev);
  const evidence = [...imgs.map((b, n) => imageBlock(t, ev, b, n, Math.min(w - 2, imageSize(b).nat), o.idp)), ...of("table").map(blk), ...of("code").map(blk)].filter(Boolean);
  const links = of("links")[0];
  return [
    summary ? section(t, "Summary", md(t, `${o.idp}-sum-${ev.id}`, summary.text, { size: 14, lh: "21px" })) : null,
    links ? section(t, "Try it", tryIt(t, ev, links, w, o.idp)) : null,
    evidence.length ? section(t, "Evidence", v_flex().gap(12).children(evidence)) : null,
    ...texts.map(blk),
    ...["diff_summary", "pr_stack", "timeline", "compare"].flatMap((ty) => of(ty).map(blk)),
    of("bullets")[0] ? section(t, "How to check it yourself", checklist(t, ev, of("bullets")[0], o.idp)) : null,
    ...of("bullets").slice(1).map(blk),
    ...of("links").slice(1).map(blk),
  ].filter(Boolean);
}

function verdict(view, t, ev, idp) {
  if (ev.state === "answered") return null;
  return h_flex().p(14).gap(10).items_center().rounded(10).bg(alpha(KIND.review.color, 0.07)).border_1().border_color(alpha(KIND.review.color, 0.5))
    .child(icon("review", 18, KIND.review.color))
    .child(v_flex().flex_1().min_w(0)
      .child(div().text_size(13.5).font_semibold().text_color(t.foreground).child("Your verdict"))
      .child(div().text_size(11.5).text_color(t.dim).child("Looks good closes the work. Request changes sends your words to the agent.")))
    .children(actionButtons(t, ev, `${idp}-v`, 32));
}

// The full context. o: { idp, split (the caller draws Ask), width, triage: { selected, onPick } }.
export function fullParts(view, t, ev, o = {}) {
  const idp = o.idp ?? "f";
  const width = o.width ?? contentWidth();
  const review = ev.kind === "review";
  const bo = { idp, width, triage: o.triage };
  const cbox = o.triage ? null : commentBox(view, t, ev);
  // Your own answer sits right under the option cards; with no options, under the kind's buttons (or,
  // in Triage, under "Your answer").
  const free = takesFree(ev) ? freeAnswer(view, t, ev, `${idp}-fa`, { onSent: o.onFreeSent, slot: o.freeSlot ?? "full" }) : null;
  const withOptions = ev.kind !== "review" && ev.blocks.some((b) => b.type === "options");
  const blockParts = ev.blocks.flatMap((b) => {
    const el = block(view, t, ev, b, bo);
    return b.type === "options" && withOptions ? [el, free] : [el];
  }).filter(Boolean);
  const body = ev.kind === "plan_review" ? [planPanel(t, ev)] : review ? reviewBody(view, t, ev, bo) : blockParts;
  const pickKind = o.triage && ev.kind !== "plan_review" && !ev.blocks.some((b) => b.type === "options") && !isStale(ev);
  return [
    header(t, ev),
    o.triage ? null : actionRow(view, t, ev, idp, review),
    o.triage || withOptions ? null : free,
    cbox,
    div().h(1).bg(t.border),
    ...body,
    pickKind ? section(t, "Your answer", optionCards(t, ev, actionsOf(ev), idp, o.triage)) : null,
    o.triage && !withOptions ? free : null,
    review && !o.triage ? verdict(view, t, ev, idp) : null,
    !o.triage && !o.split ? askBox(view, t, ev) : null,
  ].filter(Boolean);
}

// The large view of one image: fit to the area, with its caption.
export function zoomView(view, t, ev, n, size) {
  const b = imagesOf(ev)[n];
  if (!b) return div();
  const d = imageSize(b);
  const ratio = d.w / d.h;
  let w = Math.min(size.w, Math.round(d.nat * 1.6));
  let h = Math.round(w / ratio);
  if (h > size.h) { h = size.h; w = Math.round(h * ratio); }
  return v_flex().size_full().items_center().justify_center().gap(12)
    .child(div().rounded(10).overflow_hidden().border_1().border_color(t.border).child(image(imagePath(b.imageId)).w(w).h(h)))
    .child(h_flex().gap(10).items_center()
      .child(div().text_size(13).font_semibold().text_color(t.foreground).child(b.caption))
      .child(div().text_size(12).text_color(t.dim).child(`from ${agentName(ev) ?? orchName(ev)}`)));
}
