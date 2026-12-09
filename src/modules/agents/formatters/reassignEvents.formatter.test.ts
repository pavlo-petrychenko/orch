import { expect, test } from "bun:test";

import { formatReassignEvents, reassignEventsArgs } from "./reassignEvents.formatter.ts";

test("two operands are the source and the target; any other count is refused", () => {
  expect(reassignEventsArgs(["ag-1", "lane"])).toEqual({
    ok: true,
    value: { from: "ag-1", to: "lane" },
  });
  expect(reassignEventsArgs(["ag-1"]).ok).toBe(false);
  expect(reassignEventsArgs(["a", "b", "c"]).ok).toBe(false);
});

test("the output says how many events moved and where", () => {
  expect(formatReassignEvents({ from: "lane", to: "lane-2", moved: 2 })).toEqual([
    "moved 2 live event(s) from lane to lane-2",
  ]);
});
