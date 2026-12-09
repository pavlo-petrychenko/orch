import {
  ARGS_EXIT_CODE,
  FAILURE_EXIT_CODE,
  LONG_CALL_MARGIN_S,
  MS_PER_SECOND,
  SUCCESS_EXIT_CODE,
} from "@/cli/cli.constants.ts";
import { OrchRpcClient } from "@/cli/rpc.client.ts";
import type { AppContext } from "@/core/types/context.typedefs.ts";
import type { OperationDescriptor } from "@/core/types/operation.typedefs.ts";
import { scanArgs } from "@/core/utils/args.utils.ts";
import { TRANSPORT_ENTRIES } from "@/modules/meta/constants/help.constants.ts";

export type CliResult = {
  readonly lines: readonly string[];
  readonly exitCode: number;
  readonly stderrMessage: string | null;
};

function failure(exitCode: number, message: string): CliResult {
  return { lines: [], exitCode, stderrMessage: message };
}

/** `orch`, `orch -h` and `orch --help` are `help`; `orch -V` and `--version` are
 * `version`. Everything else is matched against the operations' CLI paths. */
function normalize(argv: readonly string[]): readonly string[] {
  const first = argv[0];
  if (first === undefined || first === "-h" || first === "--help") return ["help"];
  if (first === "-V" || first === "--version") return ["version"];
  return argv;
}

/** The longest CLI path that prefixes the tokens wins, so `daemon` and `daemon run`
 * could coexist. */
function matchOperation(
  operations: readonly OperationDescriptor[],
  tokens: readonly string[],
): { readonly operation: OperationDescriptor; readonly rest: readonly string[] } | null {
  let best: {
    operation: OperationDescriptor;
    rest: readonly string[];
    length: number;
  } | null = null;
  for (const operation of operations) {
    const cli = operation.cli;
    if (cli === null) continue;
    for (const path of [cli.path, ...cli.aliases]) {
      const matches = path.every((segment, index) => tokens[index] === segment);
      if (matches && (best === null || path.length > best.length)) {
        best = { operation, rest: tokens.slice(path.length), length: path.length };
      }
    }
  }
  return best === null ? null : { operation: best.operation, rest: best.rest };
}

function usageHelp(usage: string, summary: string): CliResult {
  return {
    lines: [`usage: orch ${usage}`, "", summary],
    exitCode: SUCCESS_EXIT_CODE,
    stderrMessage: null,
  };
}

/** The usage and description of a command whose arguments ask for `--help` or `-h`,
 * or null when they do not. It needs no context and no daemon, so nothing the command
 * would do can happen before it is answered. `mcp` and `hook` are transports, not
 * operations, so their entries come from the help constants. */
export function commandHelp(
  argv: readonly string[],
  operations: readonly OperationDescriptor[],
): CliResult | null {
  const entry = TRANSPORT_ENTRIES.find(
    (candidate) => candidate.usage.split(" ")[0] === argv[0],
  );
  if (entry !== undefined) {
    return scanArgs(argv.slice(1), []).wantsHelp
      ? usageHelp(entry.usage, entry.summary)
      : null;
  }
  const match = matchOperation(operations, normalize(argv));
  const cli = match?.operation.cli;
  if (match === null || cli === null || cli === undefined) return null;
  return scanArgs(match.rest, cli.flags).wantsHelp
    ? usageHelp(cli.usage, match.operation.summary)
    : null;
}

/** Runs one CLI command: argv in, lines and an exit code out, no process exit and no
 * writes (the caller owns those). An operation that is also an RPC method runs in the
 * daemon; one that is not runs here. */
export async function runCli(
  argv: readonly string[],
  ctx: AppContext,
  client: OrchRpcClient,
): Promise<CliResult> {
  const help = commandHelp(argv, ctx.registry.operations);
  if (help !== null) return help;
  const tokens = normalize(argv);
  const match = matchOperation(ctx.registry.operations, tokens);
  if (match === null) {
    return failure(
      ARGS_EXIT_CODE,
      `unknown command: ${tokens.join(" ")}\nrun \`orch help\` for the list`,
    );
  }
  const { operation, rest } = match;
  const cli = operation.cli;
  if (cli === null)
    return failure(FAILURE_EXIT_CODE, `${operation.name} has no CLI binding`);

  const parsed = cli.parseArgs(rest);
  if (!parsed.ok)
    return failure(ARGS_EXIT_CODE, `orch ${cli.usage}: ${parsed.error.message}`);

  const outcome = operation.surfaces.includes("rpc")
    ? await client.call(
        operation.name,
        parsed.value,
        cli.longRunning
          ? (ctx.config.events.waitMaxS + LONG_CALL_MARGIN_S) * MS_PER_SECOND
          : ctx.config.rpc.callTimeoutMs,
      )
    : await ctx.registry.invokeOperation(ctx, {
        name: operation.name,
        input: parsed.value,
        caller: "person",
        surface: "cli",
      });
  if (!outcome.ok) {
    const code = "code" in outcome.error ? outcome.error.code : null;
    const exitCode = code === "invalid_input" ? ARGS_EXIT_CODE : FAILURE_EXIT_CODE;
    return failure(exitCode, `orch: ${outcome.error.message}`);
  }

  const rendered = cli.render(outcome.value);
  if (!rendered.ok) return failure(FAILURE_EXIT_CODE, `orch: ${rendered.error}`);
  return { lines: rendered.value, exitCode: SUCCESS_EXIT_CODE, stderrMessage: null };
}
