import { expect, test } from "bun:test";

import { EventUpdateInputSchema } from "./eventUpdate.schema.ts";

test("an update must change something", () => {
  expect(EventUpdateInputSchema.safeParse({ id: "ev_1" }).success).toBe(false);
  expect(EventUpdateInputSchema.safeParse({ id: "ev_1", title: "new" }).success).toBe(
    true,
  );
  expect(EventUpdateInputSchema.safeParse({ id: "ev_1", priority: 1 }).success).toBe(
    true,
  );
  expect(EventUpdateInputSchema.safeParse({ id: "ev_1", kind: "fyi" }).success).toBe(
    false,
  );
});
