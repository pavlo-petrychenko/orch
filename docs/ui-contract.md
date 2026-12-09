# UI contract

What orch writes for a UI and what a UI may rely on. orch is the only writer: a UI
reads, and acts through the CLI (`orch answer`, `allow`, `deny`, `keep`, `snooze`, `ask`,
`resolve`). Files live in `~/.orch/ui/` (`OrchPaths.ui`); images in `~/.orch/images/`.

## How the files change

- Every file is written whole to a hidden temporary name in the same folder and renamed,
  so a reader sees the old file or the new one, never half of one.
- orch rewrites `board.json` only when something a reader sees has changed, and within a
  few seconds of the change (the daemon loop runs after every call and at least every
  `timers.tick_s`). A UI watches the file's mtime, or polls `rev`.
- `rev` is the event-log sequence number the snapshot reflects. It only grows; a UI that
  holds the same `rev` holds the same board.
- `v` is the shape version (now 1). A UI that does not know `v` must show nothing
  rather than guess.

## `board.json`

| Field | Meaning |
|---|---|
| `v`, `rev`, `at` | shape version, revision, build time in epoch ms |
| `writtenAt` | when orch last wrote the file, epoch ms: at least every 30 s even when nothing changed. A UI that sees it more than 90 s old knows orchd is not running |
| `person` | the person orch works for: `{id, name}` (see below) |
| `orchestrators[]` | one per orchestrator that is not archived or closed, oldest first |
| `workspaces[]` | the choices for a new orchestrator's workspace, in order, `other` last |
| `queue[]` | every live event of every orchestrator, highest priority first, then oldest |
| `agents[]` | every agent that is not closed, oldest first |
| `locks[]` | every lock someone holds or waits for, in any orchestrator |
| `activity[]` | events that ended in the last 24 h (fyi included), newest first, at most 30 |

`person`: `id` is always `person`, the id that names the person wherever orch stores who
acted: `answer.by`, `resolution.by` and the `from` / `to` of an Ask message in
`events/<id>.json`. `name` is `person.name` from `config.toml`, or null while the config
leaves it at the default. A UI never shows or compares a name of its own: the Herdr mod
draws the person's avatar as the first letter of `name`, or "you" when it is null.

`orchestrators[]` entry: `id`, `name`, `terminalId` (null when it has none),
`status`, `error`, `summary`, `counts`, `workspace` and `spaceId` (null for an orchestrator orch
did not create), `model`, `tagged`, `lastAt`.

- `status` is `working` while its terminal runs a prompt, `idle` after its Stop, and
  `unknown` before orch has seen either. It is derived from hooks, never from the screen.
  `failed` is an orchestrator orch created that has no terminal because its last start
  failed; `error` then holds the reason, and orch tries again (30 s, 1 min, 2 min, 4 min,
  then every 5 min). `error` is null for every other status.
- `model` is the `--model` of the orchestrator's stored launch as written (`opus`, `fable`), so a
  restart keeps it; null when the launch names none, and for an orchestrator orch did not create.
- `summary` is one derived line: what waits on the person (count and the most urgent title) and
  how many agents work. It is not written by the orchestrator.
- `counts`: `waiting` (live events that are not snoozed or handed back), `p1`, `p2`, `p3` (the same
  split), `agents`, `agentsWorking`.
- `tagged` is `{eventId, title, at}` of the newest live, not snoozed event the
  orchestrator raised itself (no agent), else null. The UI shows it as "tagged you".
- `lastAt` is the last change seen: the orchestrator, its terminal's rest, its agents'
  states and its own events.

`workspaces[]` entry: `id`, `label` (what to show) and `path` (the folder as written in
`[workspaces.<id>]` of `config.toml`, so it may start with `~`; null for `other`). The
choices come from the config, so a UI renders them from this list and never lists them
itself. The id is what `orch ui new-orchestrator <name> --workspace <id>` takes. The
orchestrator works in the folder and gets every git repo directly under it as scope.
`other` is no workspace: the orchestrator works in its own home folder
(`orchestrators/<name>/` in `ORCH_HOME`) with no repos. The list changes when the config
is edited and the next event is logged.

`queue[]` entry: `id`, `kind`, `priority` (1 to 3), `state`, `title`, `from`
(`orchestrator / agent`, or just the orchestrator), `createdAt`, `asks` (messages in
the Ask thread), `plan` (null, or for a `plan_review` event the object in
"Plans" below), `orchestratorId`, `agentId` and `agent` (null for the orchestrator's
own event), `line`, `pings`, `snoozedUntil`, `staleRemoveAt`, `heldBy` (for a `handed_back` event, who has it: the agent's name, else `orchestrator <name>`; null otherwise), `images` (the number of
image blocks), `orchestratorClosed` (true when its orchestrator was closed: the event stays
until resolved, and a UI marks it "(orchestrator closed)"). `state` is `open`, `snoozed`, `stale`, `answered` or `handed_back`. A UI shows
`snoozed` apart (or not at all), marks `stale` as about to be removed, and shows
`handed_back` apart as "with the agent or orchestrator": it does not wait on the person.

`agents[]` entry: `id`, `name`, `orchestratorId`, `orchestrator`, `terminalId`,
`spaceId` (the space orch started it in, or null), `state` (the agent state machine),
`since`, `deadlineAt`, `line` (why it is in that state), `waiting` (its live events that
are not snoozed), `personActive`, `personActiveUntil` and `locks`.

- `personActiveUntil` is the epoch ms until which the person is taken to be typing to the agent
  (null if the person never did). `personActive` is that value compared with `at`, the build time;
  a UI that stays open should compare `personActiveUntil` with its own clock. The Agents
  tab shows a "you're in it" chip while it is in the future. A message orch typed
  (`agent_message`, a lock notice) never sets it.
- `locks` is what the agent holds or waits for: `[{name, role}]`, `role` being `holds` or
  `queued`. The Agents tab shows each as a small lock icon and the name.

`locks[]` entry: `orchestratorId`, `name`, `holder` (null, or `{agentId, agent, reason,
since, expiresAt}`) and `queue` (`[{agentId, agent, reason, since}]`, next first). A lock
nobody holds or waits for is not listed. Locks are per orchestrator: two orchestrators
may each have a `prod`.

A message between agents shows in `activity[]` as an `fyi` entry titled
`<from> → <to>: <text>`.

`activity[]` entry: `id`, `kind`, `title`, `from`, `orchestratorId`, `state`
(`resolved` or `expired`), `at`.

New fields are added without a new `v`; a reader ignores a field it does not know.

## `events/<id>.json`

One file for every event in `queue` or `activity`; it is removed when the event leaves
both. It holds the full view: `id`, `kind`, `priority`, `state`, `title`, `line`,
`blocks`, `orchestrator`, `agent`, the times (`createdAt`, `updatedAt`, `touchedAt`),
`pings`, `snoozedUntil`, `staleRemoveAt`, `permission` (tool name and input, for a
permission), `answer`, `resolution`, `asks` and `plan`. A file is rewritten only when the event's
version changes.

`blocks` is a list of objects with a `type`:

| Type | Fields (all blocks but `image`, `options` and `links` may carry a `title`) |
|---|---|
| `text` | `text`, optional `tone` (`normal` or `red`) |
| `bullets` | `items[]` of strings |
| `image` | `imageId` (a file in `images/`), `caption` |
| `table` | `cols[]`, `rows[][]` (one cell per column), optional `hi` (row to highlight), `widths[]` |
| `code` | `text`, `lang` |
| `diff_summary` | `total`, `files[]` with `path`, `added`, `removed` |
| `options` | `items[]` with `key`, `label`, `detail`, optional `short`, `rec` |
| `links` | `items[]` with `kind`, `label`, `url` |
| `pr_stack` | `base`, `prs[]` with `number`, `role`, `ci`, `review`, optional `note` |
| `timeline` | `steps[]` with `at`, `label`, `status` (`done`, `fail`, `wait`, `todo`), optional `note` |
| `compare` | `rows[]` with `label`, `value`, optional `note` |

The exact fields are the zod schemas in `src/modules/events/schemas/blocks.schema.ts`; a
UI ignores a block type it does not know.

## Actions

A UI never writes a file. It runs the CLI and re-reads the board:

| Action | Command |
|---|---|
| answer a question, go, review, manual action or general event | `orch answer <event> [--text] [--keep-open] <option or text>`: `--text` sends the words as they are, never read as an option; `--keep-open` hands the event back once the answer is delivered |
| allow or deny a permission | `orch allow <event> [--always]`, `orch deny <event> [reason]` (the reason is the free-text answer to a permission) |
| keep a stale event | `orch keep <event>` |
| snooze | `orch snooze <event> <duration>` |
| ask without resolving | `orch ask <event> [--hand-back] "<text>"`: `--hand-back` also hands the event back (not a permission or plan review) |
| close | `orch resolve <event>` |

A `plan_review` event is answered in plan review, not here.

### `orch ui <verb>`: the same actions for a UI

The Herdr mod runs these, never the plain commands, so it reads a result rather than an
exit code. Each takes the plain command's words and prints one JSON line:

```json
{"ok": true, "verb": "answer", "rev": 812, "value": {"...": "the plain command's output"}, "error": null}
```

- Verbs: `answer`, `allow`, `deny`, `keep`, `snooze`, `ask`, `resolve`,
  `new-orchestrator` (the words of `orch new`: `<name> --workspace <id|path> [--model opus|fable]`),
  `close-orchestrator` (the words of `orch close-orchestrator`: `<name> [--agents release|close]`), `open-agent <agent id or name>
  [<orchestrator id>]` (where its session is: `terminalId`, `spaceId`, `state`).
- A refusal (unknown event, wrong state, bad words) is `ok: false` with
  `error: {code, message}` and exit code 0. Only a broken call (no daemon) exits non-zero.
- `rev` is the event-log sequence after the action. A UI keeps the button pending until
  `board.json` has a `rev` at least as high, or for a few seconds when the action changed
  nothing a reader sees (then the board is not rewritten).
- The caller is the terminal, as for every command: the mod runs it with
  `HC_TERMINAL_ID` unset, so orch sees the person.

## The Herdr mod and layout

`herdr/mods/orch` and `herdr/layouts/orch.json` in this repo. They are embedded in the
binary, and `orch ui install [--herdr-home <dir>] [--binary <path>]` copies them into
a Herdr home (default `$HERDR_APP_HOME`, else `~/.config/herdr-app`):

- `mods/orch/` and `layouts/orch.json`, plus `mods/orch/install.json`: the orch command
  and `ORCH_HOME` the mod runs.
- `data/orch-img`, a link to `<ORCH_HOME>/images`: Herdr reads images from its home.
- In `keys.json`: `global` `cmd-shift-o` = `mod.open:orch` (the layout toggle) and
  `layout:orch` `cmd-e` = `orch.triage`. A key already bound to something else stops
  the install.
- `<ORCH_HOME>/ui-install.json` records every file with its hash, the link and the keys.
  `orch ui install --remove` takes out exactly that: a file changed by hand stays, and
  `keys.json` gets its old bytes back when nobody changed it, else loses only orch's keys.
- It runs `herdr-app check mods/orch`. It never switches the layout.

The toggle: `mod.open {name: "orch"}` opens the mod with no role. It reads the shown
layout; on `orch` it switches back to the layout it stored, else it stores the shown one
and switches to `orch`, then closes. The key, the palette entry, the header's "My layout"
button and `orch ui toggle` all do this.

The main area is Herdr's shown tab (`{tab: "active"}` in `layouts/orch.json`), so it shows whatever
space Herdr shows, and more than a click on the rail moves that: another layout, a key, a script.
The mod therefore keeps the selection and the area in step. A click on an orchestrator or an agent
selects its space and tab and focuses its terminal. While the `orch` layout is up, a timer (`keepTerminal` in
`ui.js`, started once the layout is up and then every 1.5 s) selects that terminal again when the
shown tab is not its own. This is what makes the header and the terminal agree when you come back to
the layout from your own space. It leaves the main area alone while Waiting on me, a full event or a
plan is shown, and while one of its dialogs is open. A fix that did not take is tried again after 10 s.

## Plans

A `plan_review` event follows one plan across its versions. Its `plan` object (in the
`queue[]` entry and in the event file) is `reviewId`, `planId`, `projectKey`,
`version`, `url` and `status` (`pending`, `approved`, `changes_requested`, `rejected`).

- Open the plan from `plan.url`: it is the review page of the current version
  (`?project=<projectKey>&version=<version>&review=<reviewId>`). The event's `links` block
  holds the same link as "Open in plan review".
- `state: open` and `plan.status: pending`: the plan waits for the person. When the
  orchestrator reviews plans first, the event is `snoozed` until it forwards the plan
  (`orch plans forward <event>`) or `snoozedUntil` passes; the UI may show it apart.
- After a decision the event is `resolved` with `plan.status` set. A plan sent back for
  changes (`changes_requested`) opens again, as the same event, when the agent submits
  the next version: `plan.version` and `plan.reviewId` change, the event id does not.
- `orch plans` lists the open plan reviews with their links.
