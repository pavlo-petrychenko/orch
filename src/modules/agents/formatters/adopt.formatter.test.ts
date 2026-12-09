import { expect, test } from "bun:test";

import { adoptArgs, formatAdopt } from "./adopt.formatter.ts";

test("adopt takes the terminal first, then --orchestrator and an optional --name", () => {
  expect(adoptArgs(["t4", "--orchestrator", "billing"])).toEqual({
    ok: true,
    value: { terminal: "t4", orchestrator: "billing" },
  });
  expect(adoptArgs(["t4", "--orchestrator", "billing", "--name", "lane"])).toEqual({
    ok: true,
    value: { terminal: "t4", orchestrator: "billing", name: "lane" },
  });
  expect(adoptArgs(["--orchestrator", "billing"]).ok).toBe(false);
  expect(adoptArgs(["t4"]).ok).toBe(false);
});

test("the adopt line names the terminal, the agent and its state", () => {
  expect(
    formatAdopt({
      agentId: "ag-1",
      name: "lane",
      orchestrator: "billing",
      terminal: "t4",
      state: "working",
    }),
  ).toEqual(["adopted t4 as agent lane (ag-1) of billing; state working"]);
});
