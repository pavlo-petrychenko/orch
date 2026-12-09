import { expect, test } from "bun:test";

import { formatResume, resumeArgs } from "./resume.formatter.ts";

test("resume takes the agent and an optional orchestrator", () => {
  expect(resumeArgs(["lane", "--orchestrator", "t1"])).toEqual({
    ok: true,
    value: { agent: "lane", orchestrator: "t1" },
  });
  expect(resumeArgs(["lane"])).toEqual({ ok: true, value: { agent: "lane" } });
  expect(resumeArgs([]).ok).toBe(false);
});

test("the resume output names the new terminal", () => {
  expect(
    formatResume({ agentId: "ag-1", name: "lane", state: "spawning", terminal: "t-9" }),
  ).toEqual(["resuming agent lane (ag-1) in t-9; state spawning"]);
});
