import { expect, test } from "bun:test";

import { ReassignEventsInputSchema } from "./reassignEvents.schema.ts";

test("the input names two agents and refuses anything else", () => {
  expect(ReassignEventsInputSchema.parse({ from: "ag-1", to: "lane" })).toEqual({
    from: "ag-1",
    to: "lane",
  });
  expect(ReassignEventsInputSchema.safeParse({ from: "ag-1" }).success).toBe(false);
  expect(ReassignEventsInputSchema.safeParse({ from: "a", to: "b", x: 1 }).success).toBe(
    false,
  );
});
