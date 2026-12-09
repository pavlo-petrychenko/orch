import { expect, test } from "bun:test";

import { AnswerInputSchema } from "./answer.schema.ts";

test("an answer is an event and some text", () => {
  expect(AnswerInputSchema.safeParse({ id: "ev_1", text: "A" }).success).toBe(true);
  expect(AnswerInputSchema.safeParse({ id: "ev_1", text: "" }).success).toBe(false);
  expect(
    AnswerInputSchema.safeParse({ id: "ev_1", text: "A", by: "person" }).success,
  ).toBe(false);
});
