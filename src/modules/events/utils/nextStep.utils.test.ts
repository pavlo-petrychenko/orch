import { expect, test } from "bun:test";

import { configFrom } from "@/testing/fixtures/journal.fixture.ts";

import { nextStep } from "./nextStep.utils.ts";

const PERSON = configFrom({}).person;

test("an event that waits points at event_wait, a note and an fyi do not", () => {
  expect(nextStep("question", "ev_1", PERSON)).toContain(
    'orch_event_wait {"id": "ev_1"}',
  );
  expect(nextStep("go", "ev_1", PERSON)).toContain("orch_event_wait");
  expect(nextStep("general", "ev_1", PERSON)).toBe(
    "The user reads it when they can; no answer is needed. Carry on.",
  );
  expect(nextStep("fyi", "ev_1", PERSON)).toBe("Shown in Activity; nothing to wait for.");
});
