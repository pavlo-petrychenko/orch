# modules/journal

The event log and everything derived from it. State changes only by appending a domain
event; the root reducer turns it into new entity versions plus effects.

- `schemas/domainEvent` - the zod union of every event, and the outbox payloads
- `reducers/` - pure `reduce(state, event, now, timings) -> {state, effects}`; ids derive from the event seq
- `entities/` - orchestrator, agent, wake, wake chain, terminal rest; each has a `version`
  (an agent's grows only when it enters a state)
- Events are never edited: a field added later (`AgentAdopted.startsAs`) has a schema default
  that reads old log lines as before; the person's legacy id reads as `PERSON_ID`
- `reducers/agent` - the agent state machine: `nextAgent(agent, signal)`, one deadline
  timer per state entered, the wake at the deadline; `spawning` (orch waits for the
  worktree, then SessionStart) and the final `released` / `closed` have no wake of their own;
  an overdue `background` / `waiting_external` becomes `turn_ended` and wakes for that version
- `services/append` - one transaction: insert event, load slice, reduce, save changes, write effects
- `services/rebuild` - `orch admin rebuild`: replay the log into empty projections; effects dropped
- `repositories/` - the log, projection reads (`isCurrent` for timers), slice load/save, effect rows
- Effects: a timer row carries the event to append when it fires; an outbox row carries a payload.
- The journal writes timer and outbox rows; the `timers` and `outbox` modules own them after that.
