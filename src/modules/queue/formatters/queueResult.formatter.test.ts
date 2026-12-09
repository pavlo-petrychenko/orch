import { expect, test } from "bun:test";

import { formatQueueResult } from "./queueResult.formatter.ts";

test("golden: the result is one line with the event, its state and what happened", () => {
  expect(
    formatQueueResult({ id: "ev_1", state: "answered", note: "the agent gets it" }),
  ).toEqual(["ev_1 answered: the agent gets it"]);
});
