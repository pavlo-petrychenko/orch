import { expect, test } from "bun:test";

import { formatNotAnswering } from "./notAnswering.formatter.ts";

test("golden: the system line says what is wrong and that a reply writes to the orchestrator", () => {
  expect(
    formatNotAnswering(
      {
        kind: "not_answering",
        orchestratorId: "o1",
        name: "support",
        wakeCount: 3,
        oldestAt: 0,
      },
      6 * 60_000 + 5000,
    ),
  ).toBe(
    [
      "⚙️ orch · orchestrator support is not answering for 6 min",
      "3 wakes are waiting for it.",
      "<i>Reply to write to support</i>",
    ].join("\n"),
  );
});

test("one wake reads as a singular, and the name is escaped", () => {
  const text = formatNotAnswering(
    {
      kind: "not_answering",
      orchestratorId: "o1",
      name: "billing<&>",
      wakeCount: 1,
      oldestAt: 0,
    },
    60_000,
  );

  expect(text).toContain("orchestrator billing&lt;&amp;&gt; is not answering for 1 min");
  expect(text).toContain("1 wake is waiting for it.");
});
