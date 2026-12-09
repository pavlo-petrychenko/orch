# modules/ui

What the Herdr UI (`herdr/mods/orch`) runs. The UI reads `~/.orch/ui/` (`modules/board`)
and acts only through `orch ui <verb>`.

- `orch ui answer|allow|deny|keep|snooze|ask|resolve|new-orchestrator|close-orchestrator`
  - the plain command (`queue.*`, `events.resolve`, `orchestrators.new` / `.close`) with the same words and
  caller, printed as one JSON line `{ok, verb, rev, value, error}`. A refusal is `ok:
  false`, not an exit code. The UI keeps a button pending until `board.json` reaches `rev`
- `orch ui open-agent <agent>` - where an agent's session is now; showing it stays in Herdr
- `orch ui toggle` - `herdr-app do mod.open {name: orch}`: the mod remembers the shown
  layout and switches to `orch`, or back. The installed key does the same
- Install and remove of the mod and layout: `orch ui install` in `modules/install`
