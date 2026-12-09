import type { ZodType } from "zod";

import type { HOOK_EVENTS } from "@/core/constants/protocol.constants.ts";
import type { Result } from "@/core/types/result.typedefs.ts";

import type { UseCaseConstructor } from "./constructor.typedefs.ts";
import type { OperationError } from "./operation.typedefs.ts";

export type HookEvent = (typeof HOOK_EVENTS)[number];

/** The single declaration `@Hook` attaches to a class. One hook per event. */
export interface HookParams<Input, Output> {
  readonly event: HookEvent;
  readonly summary: string;
  readonly timeoutSeconds: number;
  readonly input: ZodType<Input>;
  readonly output: ZodType<Output>;
  readonly Handler: UseCaseConstructor<Input, Result<Output, OperationError>>;
}

export interface HookDescriptor {
  readonly event: HookEvent;
  readonly summary: string;
  readonly timeoutSeconds: number;
}
