import { expect, test } from "bun:test";

import { EventsService } from "@/modules/events/index.ts";
import { AgentRepository } from "@/modules/journal/index.ts";
import { makeEventsHarness, PERSON_TERMINAL } from "@/testing/fixtures/events.fixture.ts";
import { ORCH_TERMINAL } from "@/testing/fixtures/signals.fixture.ts";

function permission(harness: ReturnType<typeof makeEventsHarness>): string {
  const service = new EventsService({
    ...harness.ctx,
    caller: { scope: "agent", terminalId: "t-agent" },
  });
  const raiser = service.raiser("test");
  if (!raiser.ok) throw new Error(raiser.error.message);
  return service.createByHook(raiser.value, {
    kind: "permission",
    priority: 1,
    title: "Bash: rm -rf build",
    line: "ag-1 wants to run Bash",
    blocks: [{ type: "code", lang: "sh", text: "rm -rf build" }],
    dedupeKey: null,
    permission: {
      toolName: "Bash",
      toolInput: { command: "rm -rf build" },
      suggestions: [],
    },
  }).event.id;
}

test("allow answers a permission event, with the suggestions kept for --always", async () => {
  const harness = makeEventsHarness();
  const id = permission(harness);

  const allowed = await harness.call(
    "queue.allow",
    { id, decision: "allow", always: true },
    PERSON_TERMINAL,
  );

  expect(allowed).toMatchObject({ ok: true, value: { id, state: "answered" } });
  expect(harness.events.byId(id)?.answer).toMatchObject({
    action: "allow_always",
    by: "person",
  });
});

test("deny keeps the reason", async () => {
  const harness = makeEventsHarness();
  const id = permission(harness);

  await harness.call(
    "queue.deny",
    { id, decision: "deny", reason: "not now" },
    PERSON_TERMINAL,
  );

  expect(harness.events.byId(id)?.answer).toMatchObject({
    action: "deny",
    text: "not now",
  });
});

test("allow refuses an event that is no permission, and an orchestrator cannot allow", async () => {
  const harness = makeEventsHarness();
  const question = await harness.raise();
  const id = permission(harness);

  const wrongKind = await harness.call(
    "queue.allow",
    { id: question, decision: "allow" },
    PERSON_TERMINAL,
  );
  const byOrchestrator = await harness.call(
    "queue.allow",
    { id, decision: "allow" },
    ORCH_TERMINAL,
  );

  expect(wrongKind.ok ? "" : wrongKind.error.message).toContain(
    "is a question event, not a permission",
  );
  expect(byOrchestrator.ok ? "" : byOrchestrator.error.code).toBe("forbidden");
  expect(new AgentRepository(harness.ctx).byId("ag-1")?.state).toBe("waiting_person");
});

test("a permission already closed in the terminal cannot be allowed afterwards", async () => {
  const harness = makeEventsHarness();
  const id = permission(harness);
  await harness.call(
    "events.resolve",
    { id, reason: "answered in the terminal" },
    PERSON_TERMINAL,
  );

  const late = await harness.call(
    "queue.allow",
    { id, decision: "allow" },
    PERSON_TERMINAL,
  );

  expect(late).toEqual({
    ok: false,
    error: { code: "conflict", message: `event ${id} is already resolved` },
  });
});
