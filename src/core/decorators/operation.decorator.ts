import { JsonValueSchema } from "@/core/schemas/json.schema.ts";
import type { UseCaseConstructor } from "@/core/types/constructor.typedefs.ts";
import type { AppContext } from "@/core/types/context.typedefs.ts";
import type { JsonValue } from "@/core/types/json.typedefs.ts";
import type {
  CliDescriptor,
  OperationDescriptor,
  OperationError,
  OperationParams,
} from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { scanArgs } from "@/core/utils/args.utils.ts";
import { invokeHandler } from "@/core/utils/invoke.utils.ts";
import { describeIssues } from "@/core/utils/zod.utils.ts";

export type OperationClass = abstract new (...args: never[]) => object;

/** The type-erased form of one declared operation: its static descriptor, and a
 * function that validates raw JSON, runs the use case and validates its output. */
export interface OperationBinding {
  readonly descriptor: OperationDescriptor;
  /** The use case class, so a test can watch whether a path ever reaches it. */
  readonly Handler: UseCaseConstructor<never, unknown>;
  readonly invoke: (
    ctx: AppContext,
    rawInput: JsonValue,
  ) => Promise<Result<JsonValue, OperationError>>;
}

const BINDINGS = new WeakMap<OperationClass, OperationBinding>();

function assertConsistent<Input, Output>(params: OperationParams<Input, Output>): void {
  const has = (surface: OperationParams<Input, Output>["surfaces"][number]): boolean =>
    params.surfaces.includes(surface);
  const label = `operation "${params.name}"`;
  if (has("cli") !== (params.cli !== null)) {
    throw new Error(`${label}: \`cli\` is set exactly when surfaces has "cli"`);
  }
  if (has("mcp") !== (params.mcp !== null)) {
    throw new Error(`${label}: \`mcp\` is set exactly when surfaces has "mcp"`);
  }
  if (has("mcp") && !has("rpc")) {
    throw new Error(`${label}: an MCP tool is forwarded over rpc, so it needs "rpc" too`);
  }
  if (params.scopes.length === 0) {
    throw new Error(`${label}: needs at least one caller scope`);
  }
}

function eraseCli<Input, Output>(
  params: OperationParams<Input, Output>,
): CliDescriptor | null {
  const cli = params.cli;
  if (cli === null) return null;
  return {
    path: cli.path,
    aliases: cli.aliases ?? [],
    longRunning: cli.longRunning === true,
    usage: cli.usage,
    flags: cli.flags,
    hidden: cli.hidden,
    parseArgs: (tokens) => {
      const { unknownFlag } = scanArgs(tokens, cli.flags);
      if (unknownFlag !== null) {
        return { ok: false, error: { message: `unknown flag: ${unknownFlag}` } };
      }
      const mapped = cli.mapArgs(tokens);
      if (!mapped.ok) return mapped;
      const checked = params.input.safeParse(mapped.value);
      if (!checked.success) {
        return { ok: false, error: { message: describeIssues(checked.error) } };
      }
      return { ok: true, value: JsonValueSchema.parse(checked.data) };
    },
    render: (rawOutput) => {
      const output = params.output.safeParse(rawOutput);
      if (!output.success) return { ok: false, error: describeIssues(output.error) };
      return { ok: true, value: cli.render(output.data) };
    },
  };
}

function bindOperation<Input, Output>(
  params: OperationParams<Input, Output>,
): OperationBinding {
  assertConsistent(params);
  return {
    descriptor: {
      name: params.name,
      summary: params.summary,
      surfaces: params.surfaces,
      scopes: params.scopes,
      input: params.input,
      output: params.output,
      cli: eraseCli(params),
      mcp: params.mcp,
    },
    Handler: params.Handler,
    invoke: (ctx, rawInput) =>
      invokeHandler(
        {
          label: `operation ${params.name}`,
          input: params.input,
          output: params.output,
          Handler: params.Handler,
        },
        ctx,
        rawInput,
      ),
  };
}

/** Declares an operation: one class, one declaration, three possible surfaces (a CLI
 * command, an RPC method, an MCP tool). The only effect is recording the binding;
 * registration stays an explicit list in `cli/registry.wiring.ts`, never a side
 * effect of importing a file. A contradictory declaration throws when the class is
 * defined. */
export function Operation<Input, Output>(params: OperationParams<Input, Output>) {
  const binding = bindOperation(params);
  return function <T extends OperationClass>(
    target: T,
    _context: ClassDecoratorContext<T>,
  ): T {
    BINDINGS.set(target, binding);
    return target;
  };
}

export function operationBindingOf(target: OperationClass): OperationBinding | null {
  return BINDINGS.get(target) ?? null;
}
