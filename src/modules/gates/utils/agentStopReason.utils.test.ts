import { expect, test } from "bun:test";

import { agentStopReason } from "./agentStopReason.utils.ts";

test("the block reason names both forms of each declaration, with the binary by path", () => {
  expect(agentStopReason("/opt/orch/bin/orch")).toBe(
    'Declare how this turn ends, then stop. Call orch_status_set (state done, need_orchestrator or background with until, and a short note), or run in Bash: /opt/orch/bin/orch status-set <done|need_orchestrator|background> [--until 45m] --note "..." If you wait for something outside you (CI, a review), call orch_expect, or run in Bash: /opt/orch/bin/orch expect --what "..." --by 40m',
  );
});
