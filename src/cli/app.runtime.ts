import {
  HC_TERMINAL_ID_ENV,
  LONG_CALL_MARGIN_S,
  MS_PER_SECOND,
} from "@/cli/cli.constants.ts";
import { commandHelp, runCli } from "@/cli/cli.runtime.ts";
import { buildContext } from "@/cli/context.container.ts";
import { runMcpServer } from "@/cli/mcp.server.ts";
import { hooks, operations } from "@/cli/registry.wiring.ts";
import { OrchRpcClient } from "@/cli/rpc.client.ts";
import { CLIENT_KINDS } from "@/core/constants/protocol.constants.ts";
import { createRegistry } from "@/core/utils/registry.utils.ts";
import { EnvAdapter } from "@/gateways/env/env.adapter.ts";
import { FsAdapter } from "@/gateways/fs/fs.adapter.ts";
import { StdioAdapter } from "@/gateways/stdio/stdio.adapter.ts";

const FATAL_EXIT_CODE = 1;

/** The MCP server (a long-lived stdio process) and the CLI: both build the whole
 * context, with the registry from the explicit wiring. */
export async function runApp(argv: readonly string[]): Promise<void> {
  const stdio = new StdioAdapter();
  const mode = argv[0];

  try {
    // Help is answered before anything is built, so a bad config or a missing daemon
    // never stands between a person and the usage line.
    const help = commandHelp(argv, createRegistry(operations, hooks).operations);
    if (help !== null) {
      for (const line of help.lines) stdio.write(line);
      stdio.exit(help.exitCode);
      return;
    }
    const built = await buildContext(new EnvAdapter(), new FsAdapter(), "strict");
    if (!built.ok) {
      stdio.writeStderr(`orch: ${built.error}`);
      stdio.exit(FATAL_EXIT_CODE);
      return;
    }
    const ctx = built.value;
    const terminalId = ctx.gateways.env.get(HC_TERMINAL_ID_ENV) ?? null;
    const client = (kind: (typeof CLIENT_KINDS)[number]) =>
      new OrchRpcClient(ctx.gateways.rpcSocket, ctx.paths, {
        client: kind,
        scope: terminalId === null ? "person" : "agent",
        terminalId,
      });

    if (mode === "mcp") {
      await runMcpServer({
        operations: ctx.registry.operations,
        client: client("mcp"),
        callTimeoutMs: ctx.config.rpc.callTimeoutMs,
        longCallTimeoutMs:
          (ctx.config.events.waitMaxS + LONG_CALL_MARGIN_S) * MS_PER_SECOND,
      });
      return;
    }
    const result = await runCli(argv, ctx, client("cli"));
    for (const line of result.lines) stdio.write(line);
    if (result.stderrMessage !== null) stdio.writeStderr(result.stderrMessage);
    stdio.exit(result.exitCode);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    stdio.writeStderr(`orch: ${reason}`);
    stdio.exit(FATAL_EXIT_CODE);
  }
}
