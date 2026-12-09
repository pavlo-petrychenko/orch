import { describe, expect, test } from "bun:test";

import { z } from "zod";

import { UseCase } from "@/core/base/useCase.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { makeAppContext } from "@/testing/fixtures/appContext.fixture.ts";

import { Hook, hookBindingOf } from "./hook.decorator.ts";

const InputSchema = z.object({ session: z.string() });
const OutputSchema = z.object({ seen: z.string() });
type Input = z.infer<typeof InputSchema>;
type Output = z.infer<typeof OutputSchema>;

class SeenUseCase extends UseCase<Input, Result<Output, OperationError>> {
  async execute(input: Input): Promise<Result<Output, OperationError>> {
    return { ok: true, value: { seen: input.session } };
  }
}

@Hook({
  event: "Stop",
  summary: "note a turn end",
  timeoutSeconds: 5,
  input: InputSchema,
  output: OutputSchema,
  Handler: SeenUseCase,
})
class StopHook {}

function binding() {
  const found = hookBindingOf(StopHook);
  if (found === null) throw new Error("expected a binding");
  return found;
}

describe("@Hook", () => {
  test("exposes the event, summary and timeout an installer needs", () => {
    expect(binding().descriptor).toEqual({
      event: "Stop",
      summary: "note a turn end",
      timeoutSeconds: 5,
    });
  });

  test("a class without the decorator has no binding", () => {
    class Plain {
      readonly marker = 1;
    }
    expect(hookBindingOf(Plain)).toBeNull();
  });

  test("invoke validates the payload and runs the use case", async () => {
    const ctx = makeAppContext();

    expect(await binding().invoke(ctx, { session: "s1" })).toEqual({
      ok: true,
      value: { seen: "s1" },
    });
    const bad = await binding().invoke(ctx, { session: 1 });
    expect(bad.ok ? "" : bad.error.code).toBe("invalid_input");
  });
});
