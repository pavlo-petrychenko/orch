# modules/wakes

Waking an orchestrator, and making sure it answered. The rules (coalescing, dedup by
`(entity, version)`, the ack chain) are in `journal/reducers/ackChain`; this module is
the API to them and the delivery.

- `services/wakes` - `raise`, `ack`, `pendingFor` (the Stop gate's block reason), `markBusy`, `markAtRest`
- `services/atRest` - the one "may orch type now" rule, for `wake` and `deliver_message`: the last hook was
  `Stop`, and Herdr says `idle` or `done`, or `working` with only background tasks ("1 MCP task still running")
- `services/deferralAlarm` - defers a row that cannot be typed; after 10 min logs a warning and wakes the agent's orchestrator, once per row
- `services/wakeDelivery` - the `wake` outbox channel: `terminal.send` with no `if` and never
  `force`, only when `atRest` says so; else defer
- Ack chain: re-send at 2 and 4 min, Telegram at 6 min, then re-send every 15 min (config `[wakes]`)
- `formatters/wakeMessage` - the one-line text typed into the terminal, with the ack call
- `operations/wakeAck` - `orch wake_ack` / MCP `orch_wake_ack {ids}`
- `services/sentTexts` - texts orch typed into a terminal (2 min), so the prompt hook can
  tell them from a person
- `services/orchCommand` - orch's shell command by absolute path (from the install record), named in every typed text that asks a session to call a tool, so one with no orch tools can run it in Bash
