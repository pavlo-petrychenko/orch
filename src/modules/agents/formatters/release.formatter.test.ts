import { expect, test } from "bun:test";

import { formatRelease, releaseArgs } from "./release.formatter.ts";

test("release takes the agent and an optional --orchestrator", () => {
  expect(releaseArgs(["lane"])).toEqual({ ok: true, value: { agent: "lane" } });
  expect(releaseArgs(["lane", "--orchestrator", "billing"])).toEqual({
    ok: true,
    value: { agent: "lane", orchestrator: "billing" },
  });
  expect(releaseArgs([]).ok).toBe(false);
  expect(formatRelease({ agentId: "ag-1", name: "lane", terminal: "t4" })).toEqual([
    "released agent lane (ag-1); terminal t4 is untouched",
  ]);
});
