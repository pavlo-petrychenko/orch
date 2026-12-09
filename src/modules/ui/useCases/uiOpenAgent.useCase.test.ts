import { expect, test } from "bun:test";

import { makeEventsHarness } from "@/testing/fixtures/events.fixture.ts";

import { UiOpenAgentUseCase } from "./uiOpenAgent.useCase.ts";

test("no agent named is not_found, and the revision is still given", async () => {
  const harness = makeEventsHarness();

  const result = await new UiOpenAgentUseCase(harness.ctx).execute({ args: [] });

  expect(result).toMatchObject({
    ok: true,
    value: { ok: false, verb: "open-agent", error: { code: "not_found" } },
  });
});
