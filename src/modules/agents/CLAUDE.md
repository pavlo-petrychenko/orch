# modules/agents

The Claude sessions an orchestrator supervises. The state machine itself is the pure
`journal/reducers/agent` (domain reducers live in the journal); this module is its API.

- `services/agents` - `observe(agent, signal)`: append if it changes anything, then wake
  the orchestrator at once on entering a state it owns (not for `background` /
  `waiting_external`, which wake at their deadline; not while a person is active, except a declared `done` / `need_orchestrator` turn end)
- `services/ownership` - terminal to owner, in memory; `invalidate` after any owner change
- `services/terminalWatch` - exit events plus a 30 s reconcile; a lost agent whose terminal is removed is released
- `services/worktreeJob` - the `worktree_job` outbox channel: the repo's command in the background, then `agentStarter`; a failure makes the agent lost
- `services/sessionLauncher` + `trustWatch` - `space.new`, label, trust dialog (workspace only)
- `operations/` - `adopt`, `rename`, `agent_release`, `orch_status_set`, `orch_expect`, `agent_spawn`, `agent_resume`, `agent_close`
- `adopt` starts the agent where Herdr says the session is: `done` / `idle` is `turn_ended`
  (wake now), `blocked` on a permission is `waiting_permission` (wake now), else `working`. It also moves the live events and Ask
  threads of agents released from the terminal to the new agent (`orch admin reassign-events <from> <to>` by hand)
- The default agent name is the Herdr space name; several Claude terminals in one space
  give `<space>-<n>` by start order; then the terminal id. A name is unique among
  live agents only: a released or closed agent's name is free, and a lookup says "not found (released)"
- Labels: `orch.owner=<orch id>`, `orch.agent=<agent id>`; an empty value removes one
