import { hookBindingOf } from "@/core/decorators/hook.decorator.ts";
import type { HookBinding, HookClass } from "@/core/decorators/hook.decorator.ts";
import { operationBindingOf } from "@/core/decorators/operation.decorator.ts";
import type {
  OperationBinding,
  OperationClass,
} from "@/core/decorators/operation.decorator.ts";
import type { Registry } from "@/core/types/registry.typedefs.ts";

function bindAll(classes: readonly OperationClass[]): OperationBinding[] {
  return classes.map((operationClass) => {
    const binding = operationBindingOf(operationClass);
    if (binding === null) {
      throw new Error(`${operationClass.name} has no @Operation decorator`);
    }
    return binding;
  });
}

function bindAllHooks(classes: readonly HookClass[]): HookBinding[] {
  return classes.map((hookClass) => {
    const binding = hookBindingOf(hookClass);
    if (binding === null) throw new Error(`${hookClass.name} has no @Hook decorator`);
    return binding;
  });
}

function assertUnique(kind: string, keys: readonly string[]): void {
  const seen = new Set<string>();
  for (const key of keys) {
    if (seen.has(key)) throw new Error(`duplicate ${kind}: ${key}`);
    seen.add(key);
  }
}

/** Builds the registry from the explicit class lists. Throws at wiring time (not at
 * the first request) on an undecorated class, a duplicate operation name, a duplicate
 * CLI path or a second hook for one event. */
export function createRegistry(
  operationClasses: readonly OperationClass[],
  hookClasses: readonly HookClass[],
): Registry {
  const operations = bindAll(operationClasses);
  const hooks = bindAllHooks(hookClasses);
  assertUnique(
    "operation name",
    operations.map((binding) => binding.descriptor.name),
  );
  assertUnique(
    "cli path",
    operations.flatMap((binding) => {
      const cli = binding.descriptor.cli;
      return cli === null ? [] : [cli.path, ...cli.aliases].map((path) => path.join(" "));
    }),
  );
  assertUnique(
    "hook event",
    hooks.map((binding) => binding.descriptor.event),
  );

  const operationsByName = new Map(
    operations.map((binding) => [binding.descriptor.name, binding]),
  );
  const hooksByEvent = new Map(
    hooks.map((binding) => [binding.descriptor.event, binding]),
  );

  return {
    operations: operations.map((binding) => binding.descriptor),
    hooks: hooks.map((binding) => binding.descriptor),
    invokeOperation: async (ctx, call) => {
      const binding = operationsByName.get(call.name);
      if (binding === undefined || !binding.descriptor.surfaces.includes(call.surface)) {
        return {
          ok: false,
          error: { code: "not_found", message: `unknown method: ${call.name}` },
        };
      }
      if (!binding.descriptor.scopes.includes(call.caller)) {
        return {
          ok: false,
          error: {
            code: "forbidden",
            message: `${call.name} is not available to a ${call.caller} caller`,
          },
        };
      }
      return binding.invoke(ctx, call.input);
    },
    invokeHook: async (ctx, call) => {
      const binding = hooksByEvent.get(call.event);
      if (binding === undefined) {
        return {
          ok: false,
          error: { code: "not_found", message: `no handler for hook ${call.event}` },
        };
      }
      return binding.invoke(ctx, call.payload);
    },
  };
}
