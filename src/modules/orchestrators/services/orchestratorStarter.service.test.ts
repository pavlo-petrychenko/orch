import { expect, test } from "bun:test";

import { QueueEventRepository } from "@/modules/journal/index.ts";
import { makeLifecycleHarness } from "@/testing/fixtures/lifecycle.fixture.ts";

import { OrchestratorStarterService } from "./orchestratorStarter.service.ts";

test("a hand-registered or archived orchestrator is not started", async () => {
  const h = makeLifecycleHarness();
  h.herdrCore.setStatus("t-m", "idle");
  await h.call("orchestrators.register", { name: "manual" }, "t-m");
  await h.newOrchestrator();
  await h.call("orchestrators.archive", { name: "t1" });
  const starter = new OrchestratorStarterService(h.ctx);
  const manual = h.projections.orchestratorByName("manual");
  const archived = h.projections.orchestratorByName("t1");
  if (manual === null || archived === null) throw new Error("missing");

  const fromManual = await starter.start(manual);
  const fromArchived = await starter.start(archived);

  expect(fromManual.ok ? "" : fromManual.error).toBe("orch did not create manual");
  expect(fromArchived.ok ? "" : fromArchived.error).toBe("t1 is archived");
});

test("one orchestrator never starts twice at once", async () => {
  const h = makeLifecycleHarness();
  h.herdrApp.failNext("down");
  await h.newOrchestrator();
  const orchestrator = h.projections.orchestratorByName("t1");
  if (orchestrator === null) throw new Error("missing");
  const starter = new OrchestratorStarterService(h.ctx);

  const [first, second] = await Promise.all([
    starter.start(orchestrator),
    starter.start(orchestrator),
  ]);

  expect(first.ok).toBe(true);
  expect(second.ok ? "" : second.error).toBe("t1 is being started already");
  expect(starter.isStarting(orchestrator.id)).toBe(false);
});

test("each failed start is kept on the orchestrator, and the third tells Activity once", async () => {
  const h = makeLifecycleHarness();
  h.herdrApp.failNext("down");
  await h.newOrchestrator();
  const starter = new OrchestratorStarterService(h.ctx);
  const orchestrator = () => {
    const found = h.projections.orchestratorByName("t1");
    if (found === null) throw new Error("missing");
    return found;
  };
  const fyis = () =>
    new QueueEventRepository(h.ctx)
      .finishedSince(0, 50)
      .filter((e) => e.kind === "fyi" && e.orchestratorId === orchestrator().id);

  expect(orchestrator().startFailure).toMatchObject({ failures: 1 });
  expect(fyis()).toHaveLength(0);

  h.herdrApp.failNext("down again");
  await starter.start(orchestrator());
  expect(orchestrator().startFailure).toMatchObject({
    failures: 2,
    error: expect.stringContaining("down again"),
  });
  expect(fyis()).toHaveLength(0);

  h.herdrApp.failNext("third");
  await starter.start(orchestrator());
  h.herdrApp.failNext("fourth");
  await starter.start(orchestrator());
  expect(orchestrator().startFailure).toMatchObject({ failures: 4 });
  expect(fyis()).toHaveLength(1);
  expect(fyis()[0]?.title).toBe("t1 did not start 3 times in a row");

  const started = await starter.start(orchestrator());
  expect(started.ok).toBe(true);
  expect(orchestrator().startFailure).toBeNull();
});
