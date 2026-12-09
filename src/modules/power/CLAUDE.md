# modules/power

Keeps the Mac awake while work runs: one `caffeinate -i -w <orchd pid>` child while any
orchestrator has unacked wakes or the activity probe says an agent is active.

- `services/power` - `evaluate` on every loop tick starts or stops the child; `shutdown` on stop
- `-w <pid>` ends caffeinate with the daemon, so a crash never keeps the machine awake
- `types/power` - `ActivityProbe`; the agents module plugs the real one in with `watch`
- Lid-close sleep on battery is not prevented; timer catch-up covers it
