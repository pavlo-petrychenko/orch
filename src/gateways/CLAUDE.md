# gateways

The only code that touches the outside world: disk, sockets, processes, the clock, SQLite.
One folder per gateway, each with a port and, if it is built yet, its adapter.

- `<name>.typedefs.ts` - the port: a small interface in orch's own words
- `<name>.adapter.ts` - the real implementation over `node:`, `bun:` or `Bun.`
- Real adapters: sqlite (WAL, foreign keys), fs, blobs (binary files and the content hash), clock, env, stdio, process, logger, configFile, rpcSocket,
  herdrCore (JSON-RPC, a connection per call; the one screen read is the trust dialog),
  herdrApp (`herdr-app do`, by the absolute path `proc.locate` finds), git, random, telegramHttp (send with inline buttons, a `getUpdates` long poll, `answerCallbackQuery`; reads the token, never shows it),
  claudeFiles (session transcripts under `~/.claude/projects`),
  planEventLog (agent-plan-review's `events.jsonl`, read from a byte offset, and watched),
  planReviewApi (agent-plan-review's local HTTP API, GET only; the port comes from its `server.json`)
- Every port has a fake in `src/testing/fakes/`; tests use the fake, never the adapter, except the adapter's own test.
- `gateways.typedefs.ts` is the `Gateways` bag on `AppContext`; `gateways.container.ts` builds the real one.
- Only `cli/` and the container import an adapter. A module sees a port, never an adapter.
