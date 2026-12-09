import { expect, test } from "bun:test";

import { makeEventsHarness } from "@/testing/fixtures/events.fixture.ts";
import { uiCall } from "@/testing/fixtures/ui.fixture.ts";

import { UiForwardUseCase } from "./uiForward.useCase.ts";

class NoCliUseCase extends UiForwardUseCase {
  protected readonly verb = "x";
  protected readonly target = "hello";
}

test("words the plain command cannot read are an invalid_input answer with its usage", async () => {
  const harness = makeEventsHarness();

  const out = await uiCall(harness, "ui.snooze", ["ev-1"]);

  expect(out).toMatchObject({
    ok: false,
    verb: "snooze",
    error: { code: "invalid_input" },
  });
  expect(String(Object(out["error"])["message"])).toStartWith(
    "orch snooze <event> <duration>",
  );
});

test("an unknown event is the plain command's not_found, as data", async () => {
  const harness = makeEventsHarness();

  const out = await uiCall(harness, "ui.answer", ["ev-nope", "A"]);

  expect(out).toMatchObject({ ok: false, error: { code: "not_found" } });
});

test("a target with no CLI binding is a bug in orch, not a refusal", async () => {
  const harness = makeEventsHarness();

  const result = await new NoCliUseCase(harness.ctx).execute({ args: [] });

  expect(result).toMatchObject({ ok: false, error: { code: "internal" } });
});
