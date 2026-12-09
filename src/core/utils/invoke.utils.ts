import type { ZodType } from "zod";

import { JsonValueSchema } from "@/core/schemas/json.schema.ts";
import type { UseCaseConstructor } from "@/core/types/constructor.typedefs.ts";
import type { AppContext } from "@/core/types/context.typedefs.ts";
import type { JsonValue } from "@/core/types/json.typedefs.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { describeIssues } from "@/core/utils/zod.utils.ts";

export interface HandlerSpec<Input, Output> {
  readonly label: string;
  readonly input: ZodType<Input>;
  readonly output: ZodType<Output>;
  readonly Handler: UseCaseConstructor<Input, Result<Output, OperationError>>;
}

/** The shared path of an operation or a hook: validate the raw JSON against the input
 * schema, run the use case, validate what it returned against the output schema.
 * Bad input is the caller's fault (`invalid_input`); bad output is ours (`internal`). */
export async function invokeHandler<Input, Output>(
  spec: HandlerSpec<Input, Output>,
  ctx: AppContext,
  rawInput: JsonValue,
): Promise<Result<JsonValue, OperationError>> {
  const input = spec.input.safeParse(rawInput);
  if (!input.success) {
    return {
      ok: false,
      error: { code: "invalid_input", message: describeIssues(input.error) },
    };
  }
  const result = await new spec.Handler(ctx).execute(input.data);
  if (!result.ok) return result;
  const output = spec.output.safeParse(result.value);
  if (!output.success) {
    return {
      ok: false,
      error: {
        code: "internal",
        message: `${spec.label} returned invalid output: ${describeIssues(output.error)}`,
      },
    };
  }
  return { ok: true, value: JsonValueSchema.parse(output.data) };
}
