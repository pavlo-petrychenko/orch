import { expect, test } from "bun:test";

import { EventCreateInputSchema } from "./eventCreate.schema.ts";

const BASE = { kind: "general", title: "t", blocks: [{ type: "text", text: "x" }] };

test("a creatable kind with a title and blocks is accepted, priority is 1 to 3", () => {
  expect(EventCreateInputSchema.safeParse(BASE).success).toBe(true);
  expect(EventCreateInputSchema.safeParse({ ...BASE, priority: 3 }).success).toBe(true);
  expect(EventCreateInputSchema.safeParse({ ...BASE, priority: 4 }).success).toBe(false);
  expect(EventCreateInputSchema.safeParse({ ...BASE, priority: 0 }).success).toBe(false);
});

test("system kinds, an empty or long title and unknown keys are refused", () => {
  expect(EventCreateInputSchema.safeParse({ ...BASE, kind: "permission" }).success).toBe(
    false,
  );
  expect(EventCreateInputSchema.safeParse({ ...BASE, kind: "plan_review" }).success).toBe(
    false,
  );
  expect(EventCreateInputSchema.safeParse({ ...BASE, title: "" }).success).toBe(false);
  expect(
    EventCreateInputSchema.safeParse({ ...BASE, title: "x".repeat(91) }).success,
  ).toBe(false);
  expect(EventCreateInputSchema.safeParse({ ...BASE, state: "answered" }).success).toBe(
    false,
  );
});
