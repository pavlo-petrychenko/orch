import { describe, expect, test } from "bun:test";

import { z } from "zod";

import { UseCase } from "@/core/base/useCase.base.ts";
import type { OperationError, OperationParams } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { makeAppContext } from "@/testing/fixtures/appContext.fixture.ts";

import { Operation, operationBindingOf } from "./operation.decorator.ts";

const InputSchema = z.object({ name: z.string().min(1) });
const OutputSchema = z.object({ greeting: z.string() });
type Input = z.infer<typeof InputSchema>;
type Output = z.infer<typeof OutputSchema>;

class GreetUseCase extends UseCase<Input, Result<Output, OperationError>> {
  async execute(input: Input): Promise<Result<Output, OperationError>> {
    if (input.name === "nobody") {
      return { ok: false, error: { code: "not_found", message: "no such person" } };
    }
    return { ok: true, value: { greeting: `hello ${input.name}` } };
  }
}

const GREET: OperationParams<Input, Output> = {
  name: "test.greet",
  summary: "greet someone",
  surfaces: ["cli", "rpc", "mcp"],
  scopes: ["person", "agent"],
  input: InputSchema,
  output: OutputSchema,
  Handler: GreetUseCase,
  cli: {
    path: ["greet"],
    usage: "greet <name>",
    flags: [{ name: "--loud", takesValue: false }],
    hidden: false,
    mapArgs: (tokens) => {
      const name = tokens[0];
      return name === undefined
        ? { ok: false, error: { message: "missing <name>" } }
        : { ok: true, value: { name } };
    },
    render: (output) => [output.greeting],
  },
  mcp: { toolName: "orch_greet", description: "greet" },
};

@Operation(GREET)
class GreetOperation {}

@Operation({
  ...GREET,
  name: "test.broken",
  output: z.object({ greeting: z.string().max(3) }),
})
class BrokenOperation {}

function bindingOf(operationClass: abstract new (...args: never[]) => object) {
  const binding = operationBindingOf(operationClass);
  if (binding === null) throw new Error("expected a binding");
  return binding;
}

describe("@Operation descriptor", () => {
  test("exposes the declared metadata without needing a context", () => {
    const { descriptor } = bindingOf(GreetOperation);

    expect(descriptor.name).toBe("test.greet");
    expect(descriptor.surfaces).toEqual(["cli", "rpc", "mcp"]);
    expect(descriptor.scopes).toEqual(["person", "agent"]);
    expect(descriptor.mcp).toEqual({ toolName: "orch_greet", description: "greet" });
    expect(descriptor.cli?.path).toEqual(["greet"]);
  });

  test("a class without the decorator has no binding", () => {
    class Plain {
      readonly marker = 1;
    }
    expect(operationBindingOf(Plain)).toBeNull();
  });
});

describe("@Operation invoke", () => {
  const ctx = makeAppContext();

  test("runs the use case on valid input and returns its output as JSON", async () => {
    const result = await bindingOf(GreetOperation).invoke(ctx, { name: "ada" });
    expect(result).toEqual({ ok: true, value: { greeting: "hello ada" } });
  });

  test("invalid input is invalid_input and never reaches the use case", async () => {
    const result = await bindingOf(GreetOperation).invoke(ctx, { name: "" });
    expect(result.ok).toBe(false);
    expect(result.ok ? "" : result.error.code).toBe("invalid_input");
    expect(result.ok ? "" : result.error.message).toContain("name");
  });

  test("an error the use case returns passes through unchanged", async () => {
    const result = await bindingOf(GreetOperation).invoke(ctx, { name: "nobody" });
    expect(result).toEqual({
      ok: false,
      error: { code: "not_found", message: "no such person" },
    });
  });

  test("output that breaks the output schema is an internal error", async () => {
    const result = await bindingOf(BrokenOperation).invoke(ctx, { name: "ada" });
    expect(result.ok).toBe(false);
    expect(result.ok ? "" : result.error.code).toBe("internal");
    expect(result.ok ? "" : result.error.message).toContain("test.broken");
  });
});

describe("@Operation cli binding", () => {
  const cli = bindingOf(GreetOperation).descriptor.cli;
  if (cli === null) throw new Error("expected a cli binding");

  test("parseArgs maps tokens through the input schema to JSON", () => {
    expect(cli.parseArgs(["ada"])).toEqual({ ok: true, value: { name: "ada" } });
  });

  test("parseArgs refuses a flag the command does not declare, before the mapper runs", () => {
    expect(cli.parseArgs(["ada", "--shout"])).toEqual({
      ok: false,
      error: { message: "unknown flag: --shout" },
    });
    expect(cli.parseArgs(["ada", "--loud"])).toEqual({
      ok: true,
      value: { name: "ada" },
    });
  });

  test("the descriptor carries the Handler class for a test to watch", () => {
    expect(bindingOf(GreetOperation).Handler).toBe(GreetUseCase);
  });

  test("parseArgs reports a usage error from the mapper", () => {
    expect(cli.parseArgs([])).toEqual({
      ok: false,
      error: { message: "missing <name>" },
    });
  });

  test("render validates the output and prints it", () => {
    expect(cli.render({ greeting: "hi" })).toEqual({ ok: true, value: ["hi"] });
    expect(cli.render({ greeting: 5 }).ok).toBe(false);
  });
});

function declare(overrides: Partial<OperationParams<Input, Output>>): () => void {
  return () => {
    @Operation({ ...GREET, ...overrides })
    class Declared {
      readonly marker = 1;
    }
    return Declared;
  };
}

describe("@Operation declaration checks", () => {
  test("a cli surface needs a cli binding, and the reverse", () => {
    expect(declare({ cli: null })).toThrow('exactly when surfaces has "cli"');
    expect(declare({ surfaces: ["rpc", "mcp"] })).toThrow(
      'exactly when surfaces has "cli"',
    );
  });

  test("an mcp surface needs an mcp binding and the rpc surface", () => {
    expect(declare({ mcp: null })).toThrow('exactly when surfaces has "mcp"');
    expect(declare({ surfaces: ["cli", "mcp"] })).toThrow('needs "rpc" too');
  });

  test("an operation nobody may call is a mistake", () => {
    expect(declare({ scopes: [] })).toThrow("at least one caller scope");
  });
});
