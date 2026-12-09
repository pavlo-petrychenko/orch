# modules/meta

Facts about orch itself: `ping` (the daemon's version, pid and uptime, over RPC and
MCP as `orch_ping`), `version` (this binary's) and `help` (built from the registry).
No state, no persistence.

- `operations/` - `meta.ping`, `meta.version`, `meta.help`
- `useCases/` - what each answers
- `schemas/` - input and output of each
- `formatters/` - how the CLI prints each answer
- `constants/` - the transports `help` lists by hand
