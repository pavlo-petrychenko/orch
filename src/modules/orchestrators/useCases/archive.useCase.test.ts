import { expect, test } from "bun:test";

import { TerminalWatchService } from "@/modules/agents/index.ts";
import { SupervisorService } from "@/modules/orchestrators/services/supervisor.service.ts";
import { makeLifecycleHarness } from "@/testing/fixtures/lifecycle.fixture.ts";

test("an archived orchestrator is never started again", async () => {
  const h = makeLifecycleHarness();
  await h.newOrchestrator();

  const archived = await h.call("orchestrators.archive", { name: "t1" });
  h.herdrCore.finish("terminal-1");
  await new TerminalWatchService(h.ctx).reconcile();
  await new SupervisorService(h.ctx).tick();

  expect(archived.ok && archived.value).toMatchObject({
    name: "t1",
    terminal: "terminal-1",
  });
  expect(h.projections.orchestratorByName("t1")?.terminalId).toBeNull();
  expect(h.herdrApp.spaces).toHaveLength(1);
});

test("an unknown orchestrator cannot be archived, and a hand-registered one can", async () => {
  const h = makeLifecycleHarness();
  h.herdrCore.setStatus("t-manual", "idle");
  const registered = await h.call(
    "orchestrators.register",
    { name: "manual" },
    "t-manual",
  );
  expect(registered.ok).toBe(true);

  const unknown = await h.call("orchestrators.archive", { name: "nope" });
  const manual = await h.call("orchestrators.archive", { name: "manual" });

  expect(unknown.ok ? "" : unknown.error.code).toBe("not_found");
  expect(manual.ok && manual.value).toMatchObject({
    name: "manual",
    terminal: "t-manual",
  });
  expect(h.projections.orchestratorByName("manual")?.archivedAt).not.toBeNull();
});
