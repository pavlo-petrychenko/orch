import { expect, test } from "bun:test";

import {
  HerdrEventParamsSchema,
  HerdrRpcReplySchema,
  HerdrReadReplySchema,
  HerdrSendReplySchema,
  HerdrTerminalRecordSchema,
} from "./herdrRpc.schema.ts";

test("replies, errors and notifications parse, with unknown fields passed through", () => {
  expect(
    HerdrRpcReplySchema.parse({ jsonrpc: "2.0", id: 2, result: { a: 1 } }),
  ).toMatchObject({ id: 2 });
  expect(
    HerdrRpcReplySchema.parse({
      id: 2,
      error: {
        code: -32_000,
        message: "busy",
        data: { kind: "status_mismatch", hint: "wait" },
      },
    }).error?.data?.kind,
  ).toBe("status_mismatch");
  expect(HerdrRpcReplySchema.parse({ method: "event", params: { seq: 1 } }).method).toBe(
    "event",
  );
  expect(HerdrRpcReplySchema.safeParse({ error: { message: "no code" } }).success).toBe(
    false,
  );
});

test("a terminal record, a send reply and an event carry what orch reads", () => {
  expect(
    HerdrTerminalRecordSchema.parse({
      address: "t1",
      state: "live",
      status: { app: "claude", state: "done" },
      turn: 4,
    }),
  ).toMatchObject({ address: "t1", status: { state: "done" } });
  expect(HerdrTerminalRecordSchema.safeParse({ state: "live" }).success).toBe(false);
  expect(
    HerdrSendReplySchema.parse({ turn: 5, status: "working", started: true }),
  ).toMatchObject({ turn: 5 });
  expect(
    HerdrEventParamsSchema.parse({ type: "status", terminal: "t1", seq: 9, data: null })
      .seq,
  ).toBe(9);
});

test("a read reply carries the screen text", () => {
  expect(
    HerdrReadReplySchema.parse({ text: "❯", complete: true, how: "screen" }).text,
  ).toBe("❯");
  expect(HerdrReadReplySchema.safeParse({ complete: true }).success).toBe(false);
});
