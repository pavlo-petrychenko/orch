import type { JsonValue } from "@/core/types/json.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";

import type { AppContext } from "./context.typedefs.ts";
import type { HookDescriptor, HookEvent } from "./hook.typedefs.ts";
import type {
  CallerScope,
  OperationDescriptor,
  OperationError,
  Surface,
} from "./operation.typedefs.ts";

export interface OperationCall {
  readonly name: string;
  readonly input: JsonValue;
  readonly caller: CallerScope;
  readonly surface: Surface;
}

export interface HookCall {
  readonly event: HookEvent;
  readonly payload: JsonValue;
}

/** Every declared operation and hook, built once from the explicit lists in
 * `cli/registry.wiring.ts`. Use cases are constructed per call with the context the
 * caller passes in, so the registry holds no state of its own. */
export interface Registry {
  readonly operations: readonly OperationDescriptor[];
  readonly hooks: readonly HookDescriptor[];
  readonly invokeOperation: (
    ctx: AppContext,
    call: OperationCall,
  ) => Promise<Result<JsonValue, OperationError>>;
  readonly invokeHook: (
    ctx: AppContext,
    call: HookCall,
  ) => Promise<Result<JsonValue, OperationError>>;
}
