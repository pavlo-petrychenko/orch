import { expect, test } from "bun:test";

import { WakeAckInputSchema } from "./wakeAck.schema.ts";

test("wake_ack needs at least one non-empty id", () => {
  expect(WakeAckInputSchema.safeParse({ ids: ["wk-1"] }).success).toBe(true);
  expect(WakeAckInputSchema.safeParse({ ids: [] }).success).toBe(false);
  expect(WakeAckInputSchema.safeParse({ ids: [""] }).success).toBe(false);
});
