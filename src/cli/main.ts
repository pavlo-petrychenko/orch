import { EnvAdapter } from "@/gateways/env/env.adapter.ts";
import { FsAdapter } from "@/gateways/fs/fs.adapter.ts";
import { StdioAdapter } from "@/gateways/stdio/stdio.adapter.ts";

const HOOK_EXIT_CODE = 0;

/** The composition root, and the only file that ends the process. A hook (fails open,
 * always exit 0) loads only what it needs, so the rest is imported on demand: the MCP
 * server and the CLI live in `app.runtime`. */
async function main(argv: readonly string[]): Promise<void> {
  if (argv[0] !== "hook") {
    const { runApp } = await import("@/cli/app.runtime.ts");
    await runApp(argv);
    return;
  }
  const stdio = new StdioAdapter();
  if (argv.slice(1).some((token) => token === "-h" || token === "--help")) {
    const { commandHelp } = await import("@/cli/cli.runtime.ts");
    for (const line of commandHelp(argv, [])?.lines ?? []) stdio.write(line);
    stdio.exit(HOOK_EXIT_CODE);
    return;
  }
  try {
    const { buildHookRuntime } = await import("@/cli/hook.container.ts");
    const runtime = await buildHookRuntime(new EnvAdapter(), new FsAdapter(), stdio);
    if (runtime === null) stdio.exit(HOOK_EXIT_CODE);
    else await runtime.run(argv[1] ?? "");
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    stdio.writeStderr(`orch: ${reason}`);
    stdio.exit(HOOK_EXIT_CODE);
  }
}

if (import.meta.main) {
  await main(process.argv.slice(2));
}
