# modules/orchestrators

An orchestrator is a Claude session registered by hand (M1, `managed` null) or created
by `orch new` (M2), which orch also keeps running.

- `operations/register` - `orch register [--name N] [--terminal T]`, run in the session's
  terminal: labels it `orch.orchestrator=<id>`; the same name again keeps its id
- `operations/status` - `orch status` / MCP `orch_status`: orchestrators, open wakes, agents
  with state, age and deadline; from an orchestrator's terminal, only its own; `list` is a line per agent
- `operations/new` - `orch new [--model opus|fable]` / MCP `orchestrator_new`: home from
  `formatters/claudeMd` (written once), launch stored (`--model` replaces the config's), then started
- `services/workspace` - `--workspace` as a config id, `other` (its own home, no repos) or
  a folder; the git repos directly under a folder are the scope
- `operations/archive` - `orch archive`: no more restarts, the board drops it; any orchestrator
- `operations/closeOrchestrator` - `orch close-orchestrator <name> [--agents release|close]` / MCP
  `orchestrator_close`, person only: agents, archive + `closedAt`, transcript, terminal and
  space, wakes acked, `wake_me` timers cancelled. A failed step is a note; again is a no-op
- `operations/uiClose` - `orch ui close-orchestrator`; here because `ui/operations` is full
- `services/supervisor` - ticker: a managed, not archived orchestrator with no terminal
  starts again (`--resume` if its transcript exists); a failed start waits 30 s
