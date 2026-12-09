// store.js: what orch wrote, read into memory, and the one way to act on it.
// The top level of a mod file runs once and is shared by every copy of the mod (rail, header, panel,
// dialogs), so the board lives here, not in shared(): shared() is persisted and re-renders every mod.
// A copy re-renders when the board's revision changes, through the small shared key REV.
//
// orch is the only writer of <ORCH_HOME>/ui/. The mod reads board.json and events/<id>.json and acts
// through `orch ui <verb>` (exec), which prints one JSON line {ok, verb, rev, value, error}.

import { appHome, exec, readTextFile, watchFolder, setShared, shared, notify, checking } from "herdr";

const BOARD_VERSION = 1;
const REV = "orch.rev";
// The board is re-read this often even when no watch event arrives: a watch can be reclaimed, and a Mac that
// slept or a daemon that restarted can leave one that never fires again.
const TICK_MS = 5_000;
// One reload that has not finished by then is given up on, and the next tick tries again: a host call
// (readTextFile, exec) can hang for good after a sleep.
const RELOAD_TIMEOUT_MS = 5_000;
// The watch is dropped and made again this often, whatever it did.
const WATCH_RENEW_MS = 60_000;
// orchd writes board.json at least every 30 s (writtenAt). Older than this: orchd is not running. A reload of
// our own that is older than this: the loop is stuck. Either way the line shows and the loop starts again.
const STALE_BOARD_MS = 90_000;
const STALE_RELOAD_MS = 30_000;
const RESTART_MIN_MS = 15_000;
const EXEC_MS = 20_000;
// A button stays pending until board.json reaches the action's revision; a change no reader sees does
// not rewrite the board, so the wait also ends after this long.
const PENDING_MAX_MS = 15_000;

export const store = {
  // From install.json, written by `orch ui install`: the orch command and ORCH_HOME.
  orch: null,
  orchHome: null,
  board: null,
  rev: -1,
  // id -> the event's full view (events/<id>.json).
  events: new Map(),
  // key -> { verb, at, rev }: an action that runs, or ran and waits for the board.
  pending: new Map(),
  // imageId -> { w, h } in pixels.
  dims: new Map(),
  problem: null,
  loop: 0,
  // Bumped by every reload that starts; a reload that is not the newest when it ends drops its result.
  seq: 0,
  at: -1,
  writtenAt: null,
  // When our last reload ended well, and when the loop was last started again.
  lastOk: 0,
  restartedAt: 0,
  tasks: [],
  // null, or the text of the red line: the data we show is old.
  stale: null,
};

const bump = () => setShared(REV, `${store.rev}:${store.pending.size}:${Date.now()}`);
export const touch = () => shared(REV);

export const uiDir = () => `${store.orchHome}/ui`;
export const imagePath = (imageId) => `data/orch-img/${imageId}`;

async function readJson(path) {
  const text = await readTextFile(path).catch(() => null);
  if (text == null) return null;
  try { return JSON.parse(text); } catch { return null; }
}

async function loadInstall() {
  if (store.orchHome) return true;
  const install = await readJson(`${appHome()}/mods/orch/install.json`);
  if (!install?.orchHome || !Array.isArray(install.orch)) {
    store.problem = "orch is not installed here: run `orch ui install`.";
    return false;
  }
  store.orch = install.orch;
  store.orchHome = install.orchHome;
  return true;
}

// Reads board.json, and the event files of what the board shows, when its revision moved.
export async function reload() {
  const seq = ++store.seq;
  if (!(await loadInstall())) return bump();
  const board = await readJson(`${uiDir()}/board.json`);
  if (seq !== store.seq) return;
  if (!board) { store.problem = `No board yet in ${uiDir()}: is orchd running?`; return bump(); }
  if (board.v !== BOARD_VERSION) { store.problem = `board.json has shape ${board.v}; this mod reads ${BOARD_VERSION}. Update orch and run orch ui install.`; store.board = null; return bump(); }
  store.problem = null;
  store.writtenAt = board.writtenAt ?? null;
  // The same revision and build time: nothing a reader sees moved (the heartbeat only renews writtenAt).
  if (board.rev === store.rev && board.at === store.at && store.board) return expirePending();
  const ids = [...board.queue.map((e) => e.id), ...board.activity.map((e) => e.id)];
  const views = await Promise.all(ids.map((id) => readJson(`${uiDir()}/events/${id}.json`)));
  if (seq !== store.seq) return;
  const events = new Map();
  ids.forEach((id, i) => { if (views[i]) events.set(id, views[i]); else if (store.events.has(id)) events.set(id, store.events.get(id)); });
  store.events = events;
  store.board = board;
  store.rev = board.rev;
  store.at = board.at;
  for (const [key, p] of store.pending) if (p.rev != null && p.rev <= board.rev) store.pending.delete(key);
  await loadDims();
  bump();
}

// reload() that always ends: after RELOAD_TIMEOUT_MS it is given up on (its late result is dropped by seq), and
// an error becomes the problem line. `sleep` is the caller's acx.sleep. Says whether a reload ended well.
async function reloadWithin(sleep) {
  const run = reload().then(() => "ok", (e) => { store.problem = `orch UI: ${e?.message ?? e}`; bump(); return "failed"; });
  const ended = await Promise.race([run, sleep(RELOAD_TIMEOUT_MS).then(() => "timeout")]);
  if (ended === "ok") store.lastOk = Date.now();
  else if (ended === "timeout") { store.seq++; store.problem = "orch UI: reading board.json timed out; trying again."; bump(); }
  return ended === "ok";
}

// The red line: data older than orchd's heartbeat allows, or a reload of ours that has not ended for too long.
function staleness() {
  const now = Date.now();
  const boardAge = store.writtenAt ? now - store.writtenAt : 0;
  const ownAge = store.lastOk ? now - store.lastOk : 0;
  const age = Math.max(boardAge > STALE_BOARD_MS ? boardAge : 0, ownAge > STALE_RELOAD_MS ? ownAge : 0);
  if (!age) return null;
  return `orch data is ${Math.max(1, Math.round(age / 60_000))} min old \u2014 reloading`;
}

function judge(acx) {
  const text = staleness();
  if (text !== store.stale) { store.stale = text; bump(); }
  if (text && Date.now() - store.restartedAt > RESTART_MIN_MS) launch(acx);
}

function expirePending() {
  const now = Date.now();
  let gone = false;
  for (const [key, p] of store.pending) if (now - p.at > PENDING_MAX_MS) { store.pending.delete(key); gone = true; }
  if (gone) bump();
}

// Image sizes: `file` reads the PNG header. Each image is asked once.
async function loadDims() {
  const ids = new Set();
  for (const ev of store.events.values()) for (const b of ev.blocks ?? []) if (b.type === "image" && !store.dims.has(b.imageId)) ids.add(b.imageId);
  await Promise.all([...ids].map(async (id) => {
    const r = await exec("file", ["-b", `${store.orchHome}/images/${id}`]).catch(() => null);
    const m = r && /(\d+)\s*x\s*(\d+)/.exec(r.stdout);
    store.dims.set(id, m ? { w: Number(m[1]), h: Number(m[2]) } : { w: 1600, h: 1000 });
  }));
}

// The watch loop: one kept watch on <ORCH_HOME>/ui, plus a slow tick that reads the board whether or not the
// watch fired, because a watch can be reclaimed or stay silent after a sleep or a daemon restart. A timer does
// the same on its own. Both end every wait, and every reload has a time limit. When the data is stale the loop
// and the timer are made again. A mod reload strands the old ones; `loop` lets them notice and stop.
export function startLoop(cx) {
  if (checking()) return;
  launch(cx);
}

function launch(cx) {
  const mine = ++store.loop;
  store.restartedAt = Date.now();
  if (!store.lastOk) store.lastOk = store.restartedAt;
  for (const task of store.tasks) task?.cancel?.();
  store.tasks = [];
  store.tasks.push(cx.spawn(async (acx) => {
    await reloadWithin(acx.sleep);
    judge(acx);
    acx.notify();
    let watch = null;
    let watchedAt = 0;
    while (mine === store.loop) {
      if (!store.orchHome) { await acx.sleep(TICK_MS); await reloadWithin(acx.sleep); acx.notify(); continue; }
      if (watch && Date.now() - watchedAt > WATCH_RENEW_MS) { watch.cancel?.(); watch = null; }
      if (!watch) {
        try { watch = watchFolder(uiDir()); watchedAt = Date.now(); } catch { watch = null; }
      }
      const waits = [acx.sleep(TICK_MS).then(() => "tick")];
      if (watch) waits.push(watch.then(() => "change", () => "ended"));
      const why = await Promise.race(waits);
      if (mine !== store.loop) { watch?.cancel?.(); return; }
      // A watch resolves once; a failed or finished one is made again.
      if (why !== "tick") watch = null;
      await reloadWithin(acx.sleep);
      judge(acx);
      acx.notify();
    }
  }));
  store.tasks.push(cx.timer.every(TICK_MS, (acx) => {
    if (mine !== store.loop) return;
    reloadWithin(acx.sleep).then(() => { judge(acx); acx.notify(); });
  }));
}

// `orch ui <verb> <args...>` with this install's ORCH_HOME, never as a Herdr terminal (HC_* unset): orch
// decides who calls by the terminal, and the app is the person. key: what the button shows as pending.
export async function act(key, verb, args) {
  if (!store.orch) { notify({ title: "orch is not installed here", level: "error" }); return null; }
  store.pending.set(key, { verb, at: Date.now(), rev: null });
  bump();
  const argv = ["-u", "HC_TERMINAL_ID", "-u", "HC_TERMINAL_SOCKET", `ORCH_HOME=${store.orchHome}`, ...store.orch, "ui", verb, ...args];
  const r = await exec("/usr/bin/env", argv, { timeout: EXEC_MS }).catch((e) => ({ code: -1, stdout: "", stderr: String(e?.message ?? e) }));
  let out = null;
  try { out = JSON.parse(r.stdout.trim().split("\n").pop()); } catch { out = null; }
  if (!out?.ok) {
    store.pending.delete(key);
    const why = out?.error?.message ?? (r.stderr.trim() || `orch exited ${r.code}`);
    notify({ title: `orch ${verb}: refused`, body: why, level: "error", timeout: 6000 });
    bump();
    return out;
  }
  const p = store.pending.get(key);
  if (p) p.rev = out.rev;
  await reload().catch(() => null);
  return out;
}

export const isPending = (key) => store.pending.has(key);
export const pendingFor = (eventId) => [...store.pending.keys()].some((k) => k.startsWith(`${eventId}:`));
