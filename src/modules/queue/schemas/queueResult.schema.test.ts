import { expect, test } from "bun:test";

import { QueueResultSchema } from "./queueResult.schema.ts";

test("every queue command answers with the event, its state and a note", () => {
  expect(QueueResultSchema.safeParse({ id: "e", state: "open", note: "n" }).success).toBe(
    true,
  );
  expect(QueueResultSchema.safeParse({ id: "e", state: "open" }).success).toBe(false);
});
