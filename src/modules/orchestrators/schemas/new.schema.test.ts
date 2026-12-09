import { expect, test } from "bun:test";

import { NewInputSchema } from "./new.schema.ts";

test("a new orchestrator has a lower-case name and no scope by default", () => {
  expect(NewInputSchema.parse({ name: "t1", workspace: "/ws" })).toEqual({
    name: "t1",
    workspace: "/ws",
    scope: [],
  });
  expect(NewInputSchema.safeParse({ name: "T 1", workspace: "/ws" }).success).toBe(false);
});

test("a model is opus or fable, and optional", () => {
  expect(
    NewInputSchema.parse({ name: "t1", workspace: "/ws", model: "fable" }).model,
  ).toBe("fable");
  expect(NewInputSchema.parse({ name: "t1", workspace: "/ws" }).model).toBeUndefined();
  expect(
    NewInputSchema.safeParse({ name: "t1", workspace: "/ws", model: "haiku" }).success,
  ).toBe(false);
});
