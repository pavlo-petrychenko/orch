import { expect, test } from "bun:test";

import { HookIngestInputSchema, HookIngestOutputSchema } from "./hookIngest.schema.ts";

test("the ingest input is the hook envelope", () => {
  const envelope = {
    event: "Stop",
    terminalId: "t1",
    receivedAtMs: 5,
    payload: { session_id: "s" },
  };
  expect(HookIngestInputSchema.safeParse(envelope).success).toBe(true);
  expect(HookIngestInputSchema.safeParse({ ...envelope, event: "Nope" }).success).toBe(
    false,
  );
});

test("the answer says whether a hook handled the event", () => {
  expect(
    HookIngestOutputSchema.safeParse({ accepted: true, handled: false, result: null })
      .success,
  ).toBe(true);
});
