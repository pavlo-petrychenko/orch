import { expect, test } from "bun:test";

import { EventAskReplyInputSchema } from "./eventAskReply.schema.ts";

test("a reply needs an event and some text, not too long", () => {
  expect(EventAskReplyInputSchema.safeParse({ id: "ev_1", text: "yes" }).success).toBe(
    true,
  );
  expect(EventAskReplyInputSchema.safeParse({ id: "ev_1", text: "" }).success).toBe(
    false,
  );
  expect(
    EventAskReplyInputSchema.safeParse({ id: "ev_1", text: "x".repeat(2001) }).success,
  ).toBe(false);
});
