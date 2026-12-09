import { expect, test } from "bun:test";

import { HookEnvelopeSchema } from "./hookEnvelope.schema.ts";

const ENVELOPE = { event: "Stop", terminalId: "t1", receivedAtMs: 5, payload: { a: 1 } };

test("accepts a forwarded envelope, with or without a terminal", () => {
  expect(HookEnvelopeSchema.safeParse(ENVELOPE).success).toBe(true);
  expect(HookEnvelopeSchema.safeParse({ ...ENVELOPE, terminalId: null }).success).toBe(
    true,
  );
});

test("refuses an unknown event, an empty terminal and a negative time", () => {
  expect(HookEnvelopeSchema.safeParse({ ...ENVELOPE, event: "Bogus" }).success).toBe(
    false,
  );
  expect(HookEnvelopeSchema.safeParse({ ...ENVELOPE, terminalId: "" }).success).toBe(
    false,
  );
  expect(HookEnvelopeSchema.safeParse({ ...ENVELOPE, receivedAtMs: -1 }).success).toBe(
    false,
  );
});
