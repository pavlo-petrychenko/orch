import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";
import { makeEventsHarness } from "@/testing/fixtures/events.fixture.ts";
import { uiCall } from "@/testing/fixtures/ui.fixture.ts";

import { UiAnswerOperation } from "./uiAnswer.operation.ts";

test("ui answer is a CLI command that reaches the daemon over rpc", () => {
  const [descriptor] = createRegistry([UiAnswerOperation], []).operations;

  expect(descriptor?.name).toBe("ui.answer");
  expect(descriptor?.cli?.path).toEqual(["ui", "answer"]);
  expect(descriptor?.surfaces).toEqual(["cli", "rpc"]);
});

test("an option answers the question and the JSON says so, with the revision", async () => {
  const harness = makeEventsHarness();
  const id = await harness.raise();

  const out = await uiCall(harness, "ui.answer", [id, "A"]);

  expect(out).toMatchObject({
    ok: true,
    verb: "answer",
    error: null,
    value: { id, state: "answered" },
  });
  expect(Number(out["rev"])).toBeGreaterThan(0);
});
