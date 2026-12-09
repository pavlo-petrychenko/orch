# Config

`$ORCH_HOME/config.toml` (default `~/.orch/config.toml`). Every key has a default; read
one with `orch config get <key>`, change one with `orch config set <key> <value>`. This
page covers the keys of the lifecycle (M2).

## `[person]`

| Key | Default | What it does |
|---|---|---|
| `name` | `"the user"` | What orch's texts call you: the orchestrator's `CLAUDE.md` ("working for Anna", "ask Anna"), its start prompt, wakes, answers and Asks typed to agents, and the sender of what you write from Telegram. A name set here is tied once in the orchestrator's `CLAUDE.md` to "the user", the phrase the static tool descriptions use. A new value reaches a new orchestrator's `CLAUDE.md`; an existing one keeps the file it has |

```sh
orch config set person.name Anna
```

## `[orchestrators]`

| Key | Default | What it does |
|---|---|---|
| `claude` | `"claude"` | The command that starts a session, for orchestrators and agents |
| `extra_args` | `[]` | Flags added to every orchestrator's command line, after its `--add-dir`s. `orch new --model opus\|fable` replaces a `--model` in them for that orchestrator, and keeps the rest |
| `trust_wait_s` | `30` | How long after a start orch watches the screen for the trust dialog |

### `[orchestrators."<name>"]`

One table per orchestrator, named like it. `orch config set` edits one level only, so
edit this one in the file.

| Key | Default | What it does |
|---|---|---|
| `review_plans` | `false` | `true`: a plan an agent of this orchestrator sends to plan review is held for the orchestrator first (see `[plan_review]`) |
| `messaging` | `"via_orchestrator"` | How agents of this orchestrator write to each other with `agent_message`. `via_orchestrator`: the message becomes a wake to the orchestrator ("A asks to tell B: ..."), which passes it on. `direct`: it is delivered to the other agent at once, typed as `<orch from="A">...</orch>`. A message to `orchestrator` is always a wake |

```toml
[orchestrators."billing"]
review_plans = true
```

## `[workspaces."<id>"]`

The workspaces `orch new --workspace <id>` and the UI's New orchestrator dialog offer.
There are none by default. The id is a lower-case word. `other` is always offered and cannot be defined: it means no
workspace (see below). Edit this one in the file, like `[repos]`.

| Key | Default | What it does |
|---|---|---|
| `path` | required | The folder; it may start with `~` |
| `label` | the id | What the UI shows |

```toml
[workspaces.work]
path = "~/code/work"

[workspaces.personal]
path = "~/code/personal"
```

An orchestrator created in a workspace starts there. Every git repo directly under the
folder (a `.git` folder; a worktree's `.git` file does not count, and nothing nested or
hidden does) becomes a scope repo, so its agents may be spawned in any of them. With
`other` the orchestrator starts in its own home, `$ORCH_HOME/orchestrators/<name>/`, and
has no repos; `--scope <repo>` adds one.

## `[telegram]`

The bot orch pings through, and, when `replies` is on, listens to. The token is never
written in `config.toml`: it comes from `token_env` or `token_file`. Nothing has a default:
with no `chat_id` orch never talks to Telegram.

```sh
umask 077; printf '%s' '<bot token>' > ~/.orch/telegram.token
orch config set telegram.token_file '~/.orch/telegram.token'
orch config set telegram.chat_id 123456789
```

| Key | Default | What it does |
|---|---|---|
| `chat_id` | unset | The one chat orch writes to and hears. Unset: no Telegram at all |
| `token_env` | unset | The environment variable that holds the bot token. It wins over the file |
| `token_file` | unset | A file with the bare token, or with `token_key` a JSON object that holds it |
| `token_key` | unset | The key of the token in a JSON `token_file` |
| `rate_per_second` | `1` | Most sends per second |
| `rate_per_minute` | `20` | Most sends per minute |
| `p1_after_min` / `p2_after_min` | `15` / `120` | How long a P1 or P2 event waits before its first ping |
| `max_pings` | `2` | Most pings for one event |
| `p3_digest_at` | `"09:00"` | The local time of the daily digest of P3 events |
| `replies` | `true` | `true`: the daemon long-polls the bot (`getUpdates`, about 25 s a call) and reads what the person writes back. `false`: orch only sends |

With `replies` on, only messages and button presses from `chat_id` are heard; any other
chat is ignored. The bot must have no webhook and no other process polling it: Telegram
serves `getUpdates` to one reader, and a second one gets a 409. Polling starts with the
daemon and only when `chat_id` and a token source are set. After an error it waits 2 s,
doubling up to 5 min, and logs each kind of error once until a poll works again. The
offset of the last update handled is kept in the database (`meta` key `telegram_offset`),
so a restart reads on from there.

Every message orch sends about one event is its own Telegram message, so a reply names one
event with no id typed. Orch keeps the message id of each one it sends (pings, re-pings,
its own confirmations, lines of an Ask thread, messages about an orchestrator) in the
`telegram_messages` table for 30 days. Messages use HTML: an event shows its kind and
priority, a bold title, who raised it and how long it waits, a short context, its options
and a hint; orch's own messages start with `⚙️ orch`; words of an agent or an orchestrator
start with `💬` and sit in a quote.

What an update does, as the person (the same rules as `orch answer`):

- **A reply to a message about an event** (the ping, a re-ping or orch's confirmation) answers
  that event in their own words. No id, no prefix, no template.
- **A button** is under every event message: one per option; `Done`/`Can't` for a manual
  action, `Accept`/`Changes` for a review, `Got it` for a general event, and `Open plan` for
  a plan whose link is a public one (Telegram refuses a button that points at the local
  machine, so a plan on `127.0.0.1` has none). Pressing one answers the event, removes the
  keyboard and adds `✓ You chose: B` to the message. `Changes` only asks for a reply with the
  words.
- **After a reply** orch answers `✓ Answered: …` with one button, `↩ Keep open instead`, for 10
  minutes. It turns the answer into keep-open: before the answer reached the agent, the same
  words are handed back to it as work; after, the agent is told in a message from the person to keep
  the event open.
- **A reply to a line of an Ask thread** (`💬`) is a new Ask on the event, never an answer.
  What an agent or an orchestrator writes on the thread of an event that was pinged here comes
  to the chat as such a line, as a reply to the event's message.
- **A reply to a message about an orchestrator** (not answering, lost its terminal) goes to that
  orchestrator as a message from the person.
- **A reply to anything else** gets `I can only take replies to orch messages`. The digest of P3
  events lists them and is not about one event: reply to an event's own message.
- Orch posts one short line back as a reply to their words, and a short refusal when it cannot
  (the event is closed, no such event, a word that is no option).

## `[locks]`

| Key | Default | What it does |
|---|---|---|
| `max_ttl_min` | `120` | The longest `ttl` an agent may ask for in `lock_acquire`. A longer one is refused. A lock that runs past its ttl is taken back |

## `[events]`

Only the key that hand-back adds is listed here; the stale and removal keys are in
`docs/architecture.md` (the queue lifecycle).

| Key | Default | What it does |
|---|---|---|
| `handed_back_wake_h` | `24` | How long an event may stay handed back (with its agent or orchestrator, not waiting on the person) before orch wakes the orchestrator about it, once. A re-ask or a resolve ends it |

## `[plan_review]`

How orch follows agent-plan-review. That tool appends one JSON line per plan event to
`events.jsonl` in its storage folder; orch reads it from a saved offset.

| Key | Default | What it does |
|---|---|---|
| `events_file` | `"~/.agent-plan-review/events.jsonl"` | The log to follow. Set it when plan review runs with another `AGENT_PLAN_REVIEW_HOME`. A change needs a daemon restart to move the file watch |
| `server_file` | `"~/.agent-plan-review/server.json"` | Where the plan review server says which port it listens on. Orch only reads it |
| `reconcile_s` | `60` | How often orch asks the plan review server for the plans of every terminal it owns, at boot too. It finds plans the log never announced: sent before the log existed, or while orch was down |
| `poll_s` | `5` | The longest wait between two reads. A change in the log's folder is read at once |
| `fallback_s` | `10` | After a `plan_review_submit` call, how long to wait for the plan's line before the tool call itself puts the agent in `waiting_person` |
| `orchestrator_review_min` | `20` | With `review_plans` on: how long the orchestrator holds a plan before it goes to the person by itself |
| `backfill_max_age_h` | `24` | The reconcile reads the agent's transcript to see whether it moved on after a plan. When it cannot (no transcript known, or it cannot be read), a plan older than this many hours is ignored |

The first time orch sees the log it starts at the end. The reconcile makes up for that:
it reads the server's own list, so a plan that is still waiting is found even when no
log line told of it. Of each plan only the newest version counts; older versions that
still say `pending` are ignored. Many plans that still say `pending` are abandoned, so a
pending plan found this way waits on the person only when it is the newest plan its terminal
sent (by the review's time, across all its plans) and the agent has not moved on since:
a `plan_review_check` for it is still running (its call has no result, or it went on as a
background task and no notice of its end came), or its transcript holds no prompt from
The person or orch after the plan and the last tool call of the agent is `plan_review_submit` or
`plan_review_check`. Any other pending plan is
ignored, and `orch plans sync --dry-run` says why. A plan a person closed by hand stays
closed until a new version comes. A line in the log still opens an event at once. A line or a review from a terminal orch does not
supervise is ignored. `orch plans sync` runs one reconcile now (`--dry-run` only reports).

## `[agents]`

| Key | Default | What it does |
|---|---|---|
| `extra_args` | `[]` | Flags added to every spawned agent's command line |
| `worktree_parallel` | `3` | Worktree jobs that run at the same time; the others wait |
| `worktree_timeout_min` | `20` | A worktree job that runs longer fails, and the agent goes `lost` |
| `spawn_s` | `120` | Time from the start of a session to its SessionStart; later, the agent goes `lost` |

## `[repos."<path>"]`

How `agent_spawn` makes a worktree in one repo. The path may start with `~`. A repo with
no entry uses the defaults.

| Key | Default | What it does |
|---|---|---|
| `worktree` | `git worktree add -b {branch} {folder} {base}` | The command, run in the repo with no shell |
| `folder` | `{repo_parent}/{repo_name}-{name}` | Where the worktree is; the agent's session starts there |
| `base` | `HEAD` | The base when `agent_spawn` gives none |
| `services` | `""` | The services when `agent_spawn` gives none |

Placeholders:

- `{branch}`, `{base}`, `{services}` - from `agent_spawn`, or the defaults above
- `{name}` - the agent's name
- `{repo}`, `{repo_parent}`, `{repo_name}` - the repo's path, its parent folder, its folder name
- `{folder}` - the absolute worktree folder (in `worktree` only)

An unknown placeholder is an error. A value is one argument even when it holds spaces.
If the folder exists already, the command is skipped and the session starts there.

A repo with its own worktree script (here a `make worktree` that makes
`<parent>/app-<folder>`):

```toml
[repos."~/code/acme/app"]
worktree = 'make worktree branch={branch} folder={name} services="{services}" base={base}'
folder = "{repo_parent}/app-{name}"
base = "main"
services = "api"
```

That `make worktree` takes a short name in `folder=`, not a path, so the entry passes
`{name}` there and names the resulting folder in `folder`.
