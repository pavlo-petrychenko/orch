# cli

The composition root: the one place that builds real adapters and ends the process.

- `main.ts` - picks the entry point from argv: `hook`, `mcp` or a command; wires the context
- `registry.wiring.ts` - the explicit lists of operations and hooks; an unlisted operation does not exist
- `context.container.ts` - `buildContext`: paths from `ORCH_HOME`, config, gateways, registry
- `cli.runtime.ts` - finds the command, runs local ones, forwards the rest to the daemon over RPC
- `rpc.client.ts` - connect, `hello`, call, close; maps transport errors to a clean "daemon is not answering"
- `hook.runtime.ts` - `orch hook <event>`: always exits 0; spools the event if the daemon is down
- `mcp.server.ts` - stdio MCP server; one tool per operation whose surface includes `mcp`
- Flat on purpose: no folders, at most 10 files. A module never imports from here.
