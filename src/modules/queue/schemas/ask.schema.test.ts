import { expect, test } from "bun:test";

import { AskInputSchema } from "./ask.schema.ts";

test("a question is an event and some text, not too long", () => {
  expect(AskInputSchema.safeParse({ id: "ev_1", text: "why?" }).success).toBe(true);
  expect(AskInputSchema.safeParse({ id: "ev_1", text: "x".repeat(2001) }).success).toBe(
    false,
  );
});
