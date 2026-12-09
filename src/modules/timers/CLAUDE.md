# modules/timers

Durable timers and the daemon loop. A timer row is written by the journal as an effect;
its payload is the event to append when it fires.

- `services/timerFiring` - fire due timers oldest first; `fired_at` and the append share one transaction
- A timer whose entity is no longer at `entity_version` is marked fired and does nothing
- `catchUp` runs at boot; after a clock jump the next tick fires everything overdue once
- `services/timerCancel` - marks an orchestrator's pending `wake_me` timers fired, for a closed orchestrator
- `services/timerLoop` - runs the tickers (timers, outbox, power), then sleeps until the
  earliest is due, capped at `timers.tick_s`
- `operations/wakeMe` - `orch wake_me` / MCP `orch_wake_me`: `in` or `at`, a reason
