import { expect, test } from "bun:test";

import { emptyState } from "@/modules/journal/utils/domainState.utils.ts";

import { reduceTerminalRest } from "./terminalRest.reducer.ts";

test("a change of rest state bumps the version; a repeat changes nothing", () => {
  const busy = reduceTerminalRest(emptyState(), "t1", "busy", 10).state;
  const again = reduceTerminalRest(busy, "t1", "busy", 20).state;
  const rest = reduceTerminalRest(busy, "t1", "at_rest", 30).state;

  expect(again).toBe(busy);
  expect(rest.terminals.get("t1")).toEqual({
    terminalId: "t1",
    state: "at_rest",
    changedAt: 30,
    version: 2,
  });
});
