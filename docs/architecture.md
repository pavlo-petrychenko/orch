# orch architecture

## Shape

One daemon, `orchd`, owns all state in SQLite (WAL, foreign keys on) under `ORCH_HOME`.
Everything else is a short-lived client of its unix socket.

| Entry | What it is |
|---|---|
| `orch daemon run` | the daemon: lock, migrate, listen |
| `orch <command>` | the CLI: a thin client over JSON-RPC 2.0 |
| `orch mcp` | a stdio MCP server; each tool forwards to the daemon |
| `orch hook <event>` | a Claude Code hook: reads stdin JSON, forwards, prints the daemon's decision, always exits 0, spools if the daemon is down; outside Herdr (no `HC_TERMINAL_ID`) it returns at once |
| `orch install` | writes the hooks and the MCP server into Claude Code's config (`--remove` undoes it exactly), or the launchd agent (`--launchd`) |

The socket speaks JSON-RPC 2.0, one message per line. A connection must say `hello`
first (protocol version, client kind, caller scope, terminal id); a protocol mismatch is
refused, and the scope declared there applies to every later call on that connection.

## One declaration, three surfaces

An `@Operation` carries a name, a summary, its surfaces (`cli`, `rpc`, `mcp`), the
caller scopes allowed, a zod input and output, and the use case as `Handler`. From that
one declaration the registry derives the CLI command, the RPC method and the MCP tool.
Registration is an explicit list in `src/cli/registry.wiring.ts`; an unlisted operation
does not exist. The decorator throws at declaration time if the declaration is
inconsistent (a `cli` surface without a CLI binding, no scopes, and so on).

A use case is constructed per call with the caller's `AppContext`, so the registry holds
no state.

## Layers

```
cli  ->  modules  ->  core
 |          |
 +--> gateways (ports for modules, adapters only for cli)
```

- `core/` is a kernel with no I/O. It sees a gateway only as a port.
- `gateways/<name>/` is the only I/O. Each is a `*.typedefs.ts` port plus an adapter.
- `modules/<name>/` is one feature. Its root holds only `index.ts` and `CLAUDE.md`.
- `cli/` is the composition root and the only place that builds adapters.
- `testing/` holds fakes (one per port), fixtures and helpers. `quality/` holds the
  tests that assert this structure; `src/quality/CLAUDE.md` lists them.

## Kind folders

`types constants entities reducers services useCases repositories operations hooks
schemas formatters utils`, each holding one suffix. `core/` adds `base` and `decorators`.
At most 10 files per folder, tests not counted.

## Database

`PRAGMA user_version` is the schema version. Each migration runs in one transaction.
`0001_core.sql` creates:

- `events`: the append-only log (triggers refuse UPDATE and DELETE)
- `timers`: wake-ups that must survive a restart
- `outbox`: effects to deliver with retries
- `meta`: daemon facts (pid, version, start time)

`0013_telegramMessages.sql` adds `telegram_messages`: the Telegram message id of every
message orch sent and the event or orchestrator it is about, so a reply to it needs no id.
It is not a projection: the log does not know Telegram's ids, so a rebuild leaves it alone.

`0014_personId.sql` rewrites the person's legacy id to `person` in the `queue_events`
answer, resolution and Ask thread columns. The log keeps the legacy id; its readers map
it to `person`, so a rebuild gives the same rows.

`0002_projections.sql` adds the projections the journal writes: `orchestrators`,
`agents`, `wakes` (unique per `(entity, entity_version)`), `wake_chains`,
`terminal_rest`, and `outbox.dropped_at`.

`0003_agentSignals.sql` adds the agent columns the signals need (`transcript_path`,
`stop_blocked`, `held_by`) and an index on `agents (orch_id, state)`.

`0004_lifecycle.sql` adds what orch needs to start and restart sessions itself:
`orchestrators.workspace`, `launch`, `argv`, `archived_at`, and `agents.base`,
`services`, `launch`, `argv`, `archive_path`. `launch` is the stored command, flags, cwd
and env; `argv` is what Herdr last ran.

`0005_queue.sql` adds the `queue_events` projection: one row per event of the person's queue.
The blocks, answer, resolution and Ask thread are JSON columns, because the queue only
reads them whole. The log stays the source of truth; the table is rebuilt from it.

`0006_plans.sql` adds `queue_events.plan` (a JSON column: review id, plan id, version,
link, status) and `plan_log_cursor`, where orch stopped reading the plan event log.

`0007_messaging.sql` adds `messages` (one row per message, and per notice orch sends an
agent: a lock hand-over or expiry), `grants` and `locks` (the holder and the queue as JSON
columns). All three are rebuilt from the log; the lock's expiry is a durable timer keyed by
`(lock, version)`, so a hand-over makes the old holder's timer stale.

`0010_orchestratorClosed.sql` adds `orchestrators.closed_at`: set when the person closes an
orchestrator for good (`orch close-orchestrator`). `archived_at` now holds for every
orchestrator, also one registered by hand.

`0011_orchestratorStartFailure.sql` adds `start_error`, `start_failures` and
`start_failed_at`: why the last start of an orchestrator orch created failed, and how many
failed in a row. A start that works clears them. The board shows such an orchestrator as
`failed` with the error. The supervisor waits 30 s, 1 min, 2 min, 4 min, then 5 min between
tries, and the third failure in a row writes one `fyi` to Activity.

## The queue

An event is a kind plus a list of blocks. Kinds are `question`, `permission`,
`plan_review`, `go`, `review`, `manual_action`, `general` and `fyi` (born resolved, it
only feeds Activity). Each kind names the blocks it requires, and `orch_event_create`
refuses an event without them; the tool description is built from the same table.
The lifecycle is one pure reducer (`journal/reducers/queueEvent`): `open`, then
`answered`, then `resolved`, plus `snoozed`, `stale` and `expired`. Every state change
bumps the event's version and schedules its timers keyed by `(event, version)`: Telegram
pings (P1 after `telegram.p1_after_min`, P2 after `p2_after_min`, at most `max_pings`),
stale (`events.stale_general_h` or `stale_other_h`), and removal (`remove_after_h` after
stale, unless the person presses Keep). `event_update` bumps the version, so the age starts
over. P3 events are never pinged; a daily digest lists them at `telegram.p3_digest_at`.

`handed_back` is a live state that does not wait on the person: their words are work for the
agent or the orchestrator before it asks again. It is entered three ways: an answer with
`keepOpen` (`orch answer --keep-open`), when it is delivered (it stays `answered` until
then); an Ask with `orch ask --hand-back`; and `orch_event_ask_reply {working: true}`.
A permission and a plan review are never handed back. While handed back the event is
out of the waiting counts, gets no Telegram pings (a ping needs `open`), keeps its stale
timer, and has an `event.handback` timer: after `events.handed_back_wake_h` it wakes the
orchestrator once. `event_update` (a re-ask, by the agent that raised the event, or by the
orchestrator for an event of one of its agents, which may be gone by then) moves it back
to `open` with the ping count at zero and holds the agent in `waiting_person` again; a resolve closes it. The person may still
answer a handed-back event.

### Plans

A plan an agent sends to agent-plan-review is one `plan_review` event for its whole life.
agent-plan-review appends `plan.submitted`, `plan.approved`, `plan.changes_requested`
and `plan.rejected` lines (with the Herdr terminal of the submitter) to `events.jsonl`;
`planReview/planTail` follows the file and `planReview/planReview` turns a line into a
queue change, found by the terminal's owner and the dedupe key `plan:<planId>`:

- `plan.submitted`: no event yet opens one (P2, title, version, "Open in plan review"
  link, the agent in `waiting_person`); a new version while it waits updates it; a plan
  that was sent back for changes reopens the same event at the new version
  (`EventReopened`); a plan that was approved or rejected starts a new one.
- A decision resolves the event (`by: plan_review`), moves the agent back to `working`
  and wakes the orchestrator: "lane's plan Ship it v2 was approved".
- With `[orchestrators."<name>"] review_plans = true` the event is born snoozed for
  `plan_review.orchestrator_review_min` and the orchestrator is woken to read the plan
  with the plan_review tools first; `orch plans forward <event>` or the end of the snooze
  hands it to the person.
- The `PreToolUse` of `plan_review_submit` is only a fallback: with no line within
  `plan_review.fallback_s` the agent goes to `waiting_person` as before.
- The log only tells what happens while orch reads it, and starts at its end. So
  `planReview/planReconcile` also asks plan review's server (`GET /api/reviews?terminal=`,
  through the `planReviewApi` gateway, port from its `server.json`) for the reviews of
  every terminal orch owns, at boot and every `plan_review.reconcile_s`. Of each plan only
  the newest version counts, because a version that a newer one replaced still says
  `pending` there. A decided newest version resolves the event.
- Many pending plans are abandoned: the agent went on and nobody will review them. A
  pending plan found by the reconcile (not by a log line, which still opens an event at
  once) waits on the person only when it is the newest submission of its terminal across all
  its plans, and the agent still waits on it: a `plan_review_check` for the review is still running
  (no result yet, or a result that only said it moved to a background task, with no
  `<task-notification>` or `TaskStop` for that task since), or the agent has not moved on: its transcript (the `claudeFiles` gateway,
  the path the hooks gave) holds no prompt from the person or orch after the plan (a tool
  result, a task notice and the Stop hook's note are not prompts), and its last tool call
  is `plan_review_submit` or `plan_review_check`. With no readable transcript only the
  first rule and `plan_review.backfill_max_age_h` apply. It then goes through the same
  `planReview` code as a `plan.submitted` line (the same event, the same dedupe key) and
  puts its agent in `waiting_person`. Every other pending plan is ignored; an event open
  for it is closed (`by: plan_review`, no wake) and its agent goes back to `turn_ended`
  when its last hook was a Stop, else to `working`, through the `eventsCleared` signal. An
  event that was closed by hand (`orch resolve`) keeps its plan's status `pending`, which
  is what the reconcile reads as a dismissal of that version: only a newer version opens
  the plan again. `orch plans sync [--dry-run]` runs one pass and lists what it changed
  and each plan it ignored, with the reason.

An answer reaches the agent by the first of three routes: inside its open `event_wait`;
typed into its terminal when it is at rest (`deliver_message` outbox channel, sent with
no `if`, recorded in `SentTextsService` so the prompt it causes does not read as the person
typing); or as the reason of its next Stop hook. Asking on an event delivers the same way
and never resolves it.

`PermissionRequest` raises a P1 `permission` event and the hook blocks, up to
`events.permission_wait_s`, for `orch allow|deny`. A tool result, a prompt or a Stop that
arrives first means the terminal answered, and the event closes as such. A timeout
gives no decision, so the prompt stays as it was. `AskUserQuestion` from an agent is
refused and becomes a `question` event; an orchestrator's is allowed only while the person is
typing to its terminal. After a daemon restart the permission events nobody waits on are
expired.

The UI reads `~/.orch/ui/board.json` and `~/.orch/ui/events/<id>.json`, written by orch
only; `docs/ui-contract.md` is the contract. Images live in `~/.orch/images/<sha16>.png`
(content-addressed); `orch_render_diagram` renders Mermaid or Graphviz and returns the
PNG as MCP image content.

## Lifecycle

`orch new` renders the orchestrator's home and starts claude in a new Herdr space
(`herdr-app do space.new`), cwd in the workspace, with `--session-id`. The supervisor
ticker restarts every managed, not archived orchestrator with no terminal: with
`--resume` when its transcript exists, with the same cwd and flags. The terminal watch
clears the terminal (exit event, or the 30 s reconcile, which also covers a reboot,
and which counts a live terminal without orch's label as gone).

`agent_spawn` writes the brief and appends `AgentSpawnRequested` (state `spawning`,
deadline `worktree_timeout_min`). The `worktree_job` outbox channel runs the repo's
worktree command in the background, at most `worktree_parallel` at once, then starts
the session and appends `AgentStarted` (deadline `spawn_s`). SessionStart moves it to
`working`; a missed deadline or a failed command moves it to `lost` and wakes the
orchestrator. A trust dialog right after a start is the one screen read orch does
(`herdrCore.trustPrompt`); it is answered only for a folder inside the workspace.

## Hooks and the agent state machine

Every Claude session on the machine runs the ten hooks, so `orch hook` sends `hello`
and `hook.ingest` in one round trip, and the daemon answers an unowned terminal from an
in-memory ownership map without touching SQLite. The caller is its `HC_TERMINAL_ID`,
never the session id. A hook from an owned terminal becomes an agent signal
(`AgentObserved`) or an orchestrator's busy / at-rest mark, and may return a decision:
a PreToolUse deny for the orchestrator, a Stop block for either. Any error answers "no
decision".

The agent reducer (`journal/reducers/agent`) has eleven states: `spawning`, `working`,
`turn_ended`, `background`, `waiting_person`, `waiting_permission`, `waiting_external`,
`stalled`, `lost`, `released`, `closed`. Each entry bumps the agent's version and sets exactly one deadline
timer keyed by `(agent, version)`. A state the orchestrator owns is due at once (or when
the person talking to the agent goes quiet) and raises a wake for `agent:<id>`;
`background` and `waiting_external` wake only when their deadline passes, and then the agent
moves to `turn_ended`, which the orchestrator owns, so it never sits in a state whose deadline
has already passed.

## Modules

Built:

| Module | Holds |
|---|---|
| `daemon` | boot (migrate, lock, serve, timer catch-up, the loop), `hello`, hook ingestion, `daemon run` |
| `meta` | `ping`, `version`, `help` |
| `journal` | the event schema, the append service (append, reduce and project in one transaction), the root and ack chain reducers, `admin rebuild` |
| `timers` | fire-due and catch-up, the daemon loop, `wake_me` |
| `outbox` | the dispatcher, channel outcomes, backoff |
| `wakes` | raise, ack, `pendingFor`, `markBusy` / `markAtRest`, the `wake` channel, `wake_ack` |
| `telegram` | rate limiting, the `telegram` channel (one message per event, each with its buttons; the Telegram message id is kept in `telegram_messages`), the reply poller and inbox (a reply to a message answers its event, continues its Ask thread or writes to its orchestrator, as the person), message formatters, `notify test` |
| `power` | keep the machine awake while work runs |
| `config` | `config get`, `config set` |
| `orchestrators` | `register`, `status` (and MCP `orch_status`), `list`, `new` (MCP `orchestrator_new`), `archive`, `close-orchestrator` (MCP `orchestrator_close`, person only); the supervisor |
| `agents` | adopt (starts at rest or on a permission prompt when Herdr says so; named after its Herdr space), release (also MCP `agent_release`; done by itself for a lost agent whose terminal Herdr removed), rename, `status_set`, `expect`, `spawn`, `resume`, `close`; ownership; the terminal watch; the worktree job; the trust watch |
| `signals` | the ten Claude hooks, their payload schemas, hook to signal |
| `gates` | the orchestrator tool gate, both Stop gates, the permission gate, the AskUserQuestion redirect, who the person is typing to |
| `events` | the queue's tools (`orch_event_create`, `_update`, `_resolve`, `_list`, `_wait`, `_ask_reply`), `orch show`, `orch queue`, delivery of answers, the P3 digest |
| `queue` | the person's side: `orch answer`, `allow`, `deny`, `keep`, `snooze`, `ask` |
| `images` | `orch_render_diagram` and `orch_attach_image`; the content-addressed image store |
| `board` | writes `board.json` and the event files for the UI |
| `stalls` | the 60 s transcript scan for a tool call with no result |
| `ui` | `orch ui <verb>`: the queue actions and `new` as one JSON line for the Herdr mod, `open-agent`, `toggle` |
| `install` | `orch install [--remove] [--launchd]`; `orch ui install [--remove]` (the Herdr mod and layout from `herdr/`) |
| `planReview` | the bridge to agent-plan-review: the log tail, the reconcile with its server, one `plan_review` event per plan, `orch plans`, `orch plans forward`, `orch plans sync`, the hook fallback |
| `messaging` | `agent_message` (the policy decides: a wake to the orchestrator, or a direct delivery over the events path), grants (a record, no enforcement), locks (one holder, a queue, a ttl) |

The domain state machines live in `journal`, so its reducers stay one pure function
and no module cycle appears. The other modules call `AppendService` and read
`ProjectionsRepository`.

`planEventLog` reads agent-plan-review's `events.jsonl` from a byte offset and watches its
folder; `planReviewApi` sends it GET requests; orch never writes to that tool. `blobs` reads and writes binary files and the content hash;
`clock` also says the local offset from UTC.

`dot` and `mermaid-cli` are found through `images.dot_path` and `images.mermaid_command`:
a launchd daemon has a minimal `PATH`, so set both to absolute paths there. `orch install
--launchd` writes the installing shell's `PATH` (plus the folders of `herdr-app`, `hc` and
`claude`) into the plist, and the `herdrApp` gateway runs `herdr-app` by its absolute path:
`PATH`, then `~/.local/bin`, `~/.bun/bin`, `~/.cargo/bin`, Homebrew. `herdr.app` may be a full path.
