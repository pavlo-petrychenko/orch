# modules/daemon

The one process that holds state. Boot is lock, migrate, then open the socket at
`$ORCH_HOME/orch.sock`; a second daemon is refused, a stale socket is removed.
Every connection says `hello` first (protocol check; the caller scope comes from who owns its terminal, not from the hello).

- `operations/` - `hello`, `hook.ingest` (hands the envelope to the signals hooks), `daemon.run`
- `services/` - lifecycle (loop: timers, outbox, power, terminal watch, stalls; beside it the plan follower and the Telegram reply poller, started and stopped with it), lock,
  migrate, rpcServer, spoolReplay (on boot, oldest first, marked `replayed`)
- `repositories/` - the `meta` table
- `constants/` - the migration list (append only)
