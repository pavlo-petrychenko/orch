import { describe, expect, test } from "bun:test";

import { z } from "zod";

import { UseCase } from "@/core/base/useCase.base.ts";
import { Hook } from "@/core/decorators/hook.decorator.ts";
import { Operation } from "@/core/decorators/operation.decorator.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { makeAppContext } from "@/testing/fixtures/appContext.fixture.ts";

import { createRegistry } from "./registry.utils.ts";

const EmptySchema = z.strictObject({});
const AnswerSchema = z.object({ answer: z.number() });
type Answer = z.infer<typeof AnswerSchema>;

class AnswerUseCase extends UseCase<
  Record<string, never>,
  Result<Answer, OperationError>
> {
  async execute(): Promise<Result<Answer, OperationError>> {
    return { ok: true, value: { answer: 42 } };
  }
}

const ANSWER = {
  summary: "answer",
  input: EmptySchema,
  output: AnswerSchema,
  Handler: AnswerUseCase,
  cli: null,
  mcp: null,
} as const;

@Operation({ ...ANSWER, name: "t.answer", surfaces: ["rpc"], scopes: ["person"] })
class AnswerOperation {}

@Operation({
  ...ANSWER,
  name: "t.local",
  surfaces: ["cli"],
  scopes: ["person"],
  cli: {
    path: ["local"],
    usage: "local",
    flags: [],
    hidden: false,
    mapArgs: () => ({ ok: true, value: {} }),
    render: () => [],
  },
})
class LocalOperation {}

@Operation({ ...ANSWER, name: "t.answer", surfaces: ["rpc"], scopes: ["person"] })
class DuplicateOperation {}

@Operation({
  ...ANSWER,
  name: "t.other",
  surfaces: ["cli"],
  scopes: ["person"],
  cli: {
    path: ["other"],
    aliases: [["local"]],
    usage: "other",
    flags: [],
    hidden: false,
    mapArgs: () => ({ ok: true, value: {} }),
    render: () => [],
  },
})
class AliasedOperation {}

@Hook({
  event: "Stop",
  summary: "stop",
  timeoutSeconds: 5,
  input: EmptySchema,
  output: AnswerSchema,
  Handler: AnswerUseCase,
})
class StopHook {}

@Hook({
  event: "Stop",
  summary: "stop again",
  timeoutSeconds: 5,
  input: EmptySchema,
  output: AnswerSchema,
  Handler: AnswerUseCase,
})
class SecondStopHook {}

class Undecorated {
  readonly marker = 1;
}

describe("createRegistry wiring", () => {
  test("lists the descriptors of every wired operation and hook", () => {
    const registry = createRegistry([AnswerOperation, LocalOperation], [StopHook]);

    expect(registry.operations.map((operation) => operation.name)).toEqual([
      "t.answer",
      "t.local",
    ]);
    expect(registry.hooks.map((hook) => hook.event)).toEqual(["Stop"]);
  });

  test("a class missing its decorator fails at wiring time, naming it", () => {
    expect(() => createRegistry([Undecorated], [])).toThrow(
      "Undecorated has no @Operation",
    );
    expect(() => createRegistry([], [Undecorated])).toThrow("Undecorated has no @Hook");
  });

  test("duplicates are refused: operation name, cli path, hook event", () => {
    expect(() => createRegistry([AnswerOperation, DuplicateOperation], [])).toThrow(
      "duplicate operation name: t.answer",
    );
    expect(() => createRegistry([LocalOperation, LocalOperation], [])).toThrow(
      "duplicate",
    );
    expect(() => createRegistry([LocalOperation, AliasedOperation], [])).toThrow(
      "duplicate cli path: local",
    );
    expect(() => createRegistry([], [StopHook, SecondStopHook])).toThrow(
      "duplicate hook event: Stop",
    );
  });
});

describe("createRegistry invokeOperation", () => {
  const registry = createRegistry([AnswerOperation, LocalOperation], [StopHook]);
  const ctx = makeAppContext({}, registry);
  const call = { name: "t.answer", input: {}, caller: "person", surface: "rpc" } as const;

  test("runs an operation for an allowed caller on an exposed surface", async () => {
    expect(await registry.invokeOperation(ctx, call)).toEqual({
      ok: true,
      value: { answer: 42 },
    });
  });

  test("an unknown name, or a surface the operation does not have, is not_found", async () => {
    const unknown = await registry.invokeOperation(ctx, { ...call, name: "t.nope" });
    const wrongSurface = await registry.invokeOperation(ctx, {
      ...call,
      name: "t.local",
    });

    expect(unknown.ok ? "" : unknown.error.code).toBe("not_found");
    expect(wrongSurface.ok ? "" : wrongSurface.error.code).toBe("not_found");
  });

  test("a caller outside the operation's scopes is forbidden", async () => {
    const result = await registry.invokeOperation(ctx, { ...call, caller: "agent" });

    expect(result.ok ? "" : result.error.code).toBe("forbidden");
    expect(result.ok ? "" : result.error.message).toContain("agent");
  });
});

describe("createRegistry invokeHook", () => {
  const registry = createRegistry([], [StopHook]);
  const ctx = makeAppContext({}, registry);

  test("runs the hook registered for the event", async () => {
    expect(await registry.invokeHook(ctx, { event: "Stop", payload: {} })).toEqual({
      ok: true,
      value: { answer: 42 },
    });
  });

  test("an event with no hook is not_found", async () => {
    const result = await registry.invokeHook(ctx, { event: "SessionEnd", payload: {} });
    expect(result.ok ? "" : result.error.code).toBe("not_found");
  });
});
