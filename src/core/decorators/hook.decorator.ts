import type { AppContext } from "@/core/types/context.typedefs.ts";
import type { HookDescriptor, HookParams } from "@/core/types/hook.typedefs.ts";
import type { JsonValue } from "@/core/types/json.typedefs.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { invokeHandler } from "@/core/utils/invoke.utils.ts";

export type HookClass = abstract new (...args: never[]) => object;

export interface HookBinding {
  readonly descriptor: HookDescriptor;
  readonly invoke: (
    ctx: AppContext,
    rawInput: JsonValue,
  ) => Promise<Result<JsonValue, OperationError>>;
}

const BINDINGS = new WeakMap<HookClass, HookBinding>();

function bindHook<Input, Output>(params: HookParams<Input, Output>): HookBinding {
  return {
    descriptor: {
      event: params.event,
      summary: params.summary,
      timeoutSeconds: params.timeoutSeconds,
    },
    invoke: (ctx, rawInput) =>
      invokeHandler(
        {
          label: `hook ${params.event}`,
          input: params.input,
          output: params.output,
          Handler: params.Handler,
        },
        ctx,
        rawInput,
      ),
  };
}

/** Declares the daemon-side handler of one Claude Code hook event. The only effect
 * is recording the binding; `event` and `timeoutSeconds` are what an installer writes
 * into Claude's settings. */
export function Hook<Input, Output>(params: HookParams<Input, Output>) {
  const binding = bindHook(params);
  return function <T extends HookClass>(
    target: T,
    _context: ClassDecoratorContext<T>,
  ): T {
    BINDINGS.set(target, binding);
    return target;
  };
}

export function hookBindingOf(target: HookClass): HookBinding | null {
  return BINDINGS.get(target) ?? null;
}
