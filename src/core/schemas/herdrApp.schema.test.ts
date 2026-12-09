import { expect, test } from "bun:test";

import { HerdrAppErrorReplySchema, SpaceNewReplySchema } from "./herdrApp.schema.ts";

test("a space.new reply names the space, tab and terminal; an error reply its text", () => {
  expect(
    SpaceNewReplySchema.parse({ space: "sp1", tab: "tb1", terminal: "t1", extra: 1 }),
  ).toMatchObject({ space: "sp1", terminal: "t1" });
  expect(SpaceNewReplySchema.safeParse({ space: "sp1" }).success).toBe(false);
  expect(HerdrAppErrorReplySchema.parse({ error: "unknown command" }).error).toBe(
    "unknown command",
  );
});
