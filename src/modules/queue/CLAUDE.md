# modules/queue

The person's side of the event queue: the commands the person (or their orchestrator, for what is not
theirs alone) types. The agent's side is `modules/events`.

- `orch answer <event> [--text] [--keep-open] <option|text>` - read against the event; a word that is no option is refused with the options. `--text` sends the words as they are; `--keep-open` hands the event back on delivery
- `orch allow <event> [--always]` / `orch deny <event> [reason]` - the answer to a permission prompt; the hook that waits gives Claude Code the decision
- `orch keep <event>` - a stale event stays; `orch snooze <event> <30m|2h>` - out of the pings for a while
- `orch ask <event> [--hand-back] "<text>"` - a question on the event to its agent (the orchestrator when none); never resolves it. `--hand-back` takes it out of the waiting queue as work
- Who may: the person (a terminal orch does not own) anything; an orchestrator only its own events, and of those only `question` and `general`;
  an agent nothing here. Terminal ownership decides this, not the caller scope: `HC_TERMINAL_ID` makes the person's own shell in Herdr look like an agent.
- All six print one line: event, state, what happens next. `orch queue`, `show` and `resolve` live in `modules/events`.
