import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { AnswerOperation } from "./answer.operation.ts";

test("answer is a CLI command that reaches the daemon over rpc", () => {
  const [descriptor] = createRegistry([AnswerOperation], []).operations;

  expect(descriptor?.name).toBe("queue.answer");
  expect(descriptor?.cli?.path).toEqual(["answer"]);
  expect(descriptor?.surfaces).toEqual(["cli", "rpc"]);
});
