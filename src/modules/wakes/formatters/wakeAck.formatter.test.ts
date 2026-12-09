import { expect, test } from "bun:test";

import { formatWakeAck, wakeAckArgs } from "./wakeAck.formatter.ts";

test("wake_ack takes the ids as arguments", () => {
  expect(wakeAckArgs(["wk-1", "wk-2"])).toEqual({
    ok: true,
    value: { ids: ["wk-1", "wk-2"] },
  });
  expect(wakeAckArgs([]).ok).toBe(false);
});

test("says what was acked and what was unknown", () => {
  expect(formatWakeAck({ acked: ["wk-1"], unknown: [] })).toEqual(["acked 1: wk-1"]);
  expect(formatWakeAck({ acked: [], unknown: ["wk-9"] })).toEqual([
    "acked 0: -",
    "unknown: wk-9",
  ]);
});
