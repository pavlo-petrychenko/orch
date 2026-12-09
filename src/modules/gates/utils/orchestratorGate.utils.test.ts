import { expect, test } from "bun:test";

import { ORCHESTRATOR_DENY_REASON } from "@/modules/gates/constants/gates.constants.ts";

import { orchestratorToolDenial } from "./orchestratorGate.utils.ts";

test("waiting calls are denied, a plan review long-poll and everything else is allowed", () => {
  const verdicts = [
    orchestratorToolDenial("CronCreate", {}),
    orchestratorToolDenial("mcp__x__plan_review_check", { wait_seconds: 30 }),
    orchestratorToolDenial("mcp__x__plan_review_check", {}),
    orchestratorToolDenial("Bash", {
      command: "watch -n 5 gh pr view",
      run_in_background: true,
    }),
    orchestratorToolDenial("Bash", {
      command: "while true; do x; done",
      run_in_background: true,
    }),
    orchestratorToolDenial("Bash", { command: "sleep 60" }),
    orchestratorToolDenial("Bash", { command: "npm test", run_in_background: true }),
    orchestratorToolDenial("Read", { file_path: "/x" }),
  ];

  expect(verdicts).toEqual([
    ORCHESTRATOR_DENY_REASON,
    null,
    null,
    ORCHESTRATOR_DENY_REASON,
    ORCHESTRATOR_DENY_REASON,
    null,
    null,
    null,
  ]);
});
