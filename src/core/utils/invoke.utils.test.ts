import { expect, test } from "bun:test";

import { z } from "zod";

import { UseCase } from "@/core/base/useCase.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { makeAppContext } from "@/testing/fixtures/appContext.fixture.ts";

import { invokeHandler } from "./invoke.utils.ts";

const InputSchema = z.object({ n: z.number() });
const OutputSchema = z.object({ double: z.number() });
type Input = z.infer<typeof InputSchema>;
type Output = z.infer<typeof OutputSchema>;

class DoubleUseCase extends UseCase<Input, Result<Output, OperationError>> {
  async execute(input: Input): Promise<Result<Output, OperationError>> {
    return { ok: true, value: { double: input.n * 2 } };
  }
}

const SPEC = {
  label: "operation t",
  input: InputSchema,
  output: OutputSchema,
  Handler: DoubleUseCase,
};

test("valid input reaches the use case and its output comes back as JSON", async () => {
  expect(await invokeHandler(SPEC, makeAppContext(), { n: 4 })).toEqual({
    ok: true,
    value: { double: 8 },
  });
});

test("invalid input is the caller's fault", async () => {
  const result = await invokeHandler(SPEC, makeAppContext(), { n: "4" });
  expect(result.ok ? "" : result.error.code).toBe("invalid_input");
});

test("output that breaks its schema is ours, and names the label", async () => {
  const result = await invokeHandler(
    { ...SPEC, output: z.object({ double: z.number().max(1) }) },
    makeAppContext(),
    { n: 4 },
  );
  expect(result.ok ? "" : result.error.code).toBe("internal");
  expect(result.ok ? "" : result.error.message).toContain("operation t");
});
