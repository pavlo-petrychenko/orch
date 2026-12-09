import { expect, test } from "bun:test";

import { formatOrchestratorLost } from "./orchestratorLost.formatter.ts";

test("golden: the lost-terminal text, with the name escaped", () => {
  expect(
    formatOrchestratorLost({
      kind: "orchestrator_lost",
      orchestratorId: "o1",
      name: "billing<1>",
      terminalId: "t7",
    }),
  ).toBe(
    [
      "⚙️ orch · orchestrator billing&lt;1&gt; lost its terminal",
      "Nothing can wake it until it registers again.",
      "<i>Reply to write to billing&lt;1&gt;</i>",
    ].join("\n"),
  );
});
