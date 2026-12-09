import { describe, expect, test } from "bun:test";

import { StatusOutputSchema } from "@/modules/orchestrators/schemas/status.schema.ts";
import { WakesService } from "@/modules/wakes/index.ts";
import { recordOf } from "@/testing/fixtures/events.fixture.ts";
import {
  API_TERMINAL,
  makeMessagingHarness,
} from "@/testing/fixtures/messaging.fixture.ts";
import {
  AGENT_ID,
  AGENT_TERMINAL,
  makeSignalsHarness,
  ORCH_ID,
  ORCH_TERMINAL,
} from "@/testing/fixtures/signals.fixture.ts";

test("status lists each orchestrator with its open wakes and live agents", async () => {
  const harness = makeSignalsHarness();
  const raised = new WakesService(harness.ctx).raise(ORCH_ID, "e:1", 1, "hello", "test");
  const wakeId = raised?.wakeId ?? "";

  const status = await harness.call("orchestrators.status", {}, null);

  expect(status).toEqual({
    ok: true,
    value: {
      now: harness.clock.nowMs(),
      orchestrators: [
        {
          id: ORCH_ID,
          name: "billing",
          terminal: ORCH_TERMINAL,
          openWakes: [{ id: wakeId, reason: "test", body: "hello" }],
          locks: [],
          agents: [
            {
              id: AGENT_ID,
              name: "lane",
              terminal: AGENT_TERMINAL,
              state: "working",
              since: harness.clock.nowMs(),
              deadlineAt: null,
              line: "adopted",
              personActive: false,
              personPrompt: null,
              grants: [],
            },
          ],
        },
      ],
    },
  });
});

test("from an orchestrator's terminal only its own shows; an unknown name is not found", async () => {
  const harness = makeSignalsHarness();
  harness.herdrCore.setStatus("t-k", "done");
  await harness.call("orchestrators.register", { name: "acme" }, "t-k");

  const listed = await harness.call("orchestrators.list", {}, "t-k");
  const own = StatusOutputSchema.parse(listed.ok ? listed.value : null);
  const named = await harness.call(
    "orchestrators.status",
    { orchestrator: "nobody" },
    null,
  );

  expect(own.orchestrators.map((orchestrator) => orchestrator.name)).toEqual(["acme"]);
  expect(named).toMatchObject({ ok: false, error: { code: "not_found" } });
});

describe("what the agents hold, wait for and may do", () => {
  const PROD = { name: "prod", reason: "deploy", ttl: "30m" };

  test("an agent sees its grants in its status, each agent's against its own line", async () => {
    const harness = makeMessagingHarness();
    await harness.call(
      "messaging.grant_record",
      { agent: "lane", what: "deploy to stage", scope: "api only" },
      ORCH_TERMINAL,
    );
    await harness.call(
      "messaging.grant_record",
      { agent: "api", what: "write to the prod DB" },
      ORCH_TERMINAL,
    );

    const seen = await harness.call("orchestrators.status", {}, AGENT_TERMINAL);

    const agents = StatusOutputSchema.parse(recordOf(seen)).orchestrators.flatMap(
      (orchestrator) => orchestrator.agents,
    );
    expect(agents.find((agent) => agent.name === "lane")?.grants).toEqual([
      { what: "deploy to stage", scope: "api only", until: null },
    ]);
    expect(agents.find((agent) => agent.name === "api")?.grants).toEqual([
      { what: "write to the prod DB", scope: null, until: null },
    ]);
  });

  test("an agent's status is its own orchestrator's only", async () => {
    const harness = makeMessagingHarness();

    const seen = await harness.call("orchestrators.status", {}, AGENT_TERMINAL);

    expect(
      StatusOutputSchema.parse(recordOf(seen)).orchestrators.map((o) => o.name),
    ).toEqual(["billing"]);
  });

  test("a lapsed grant is no longer listed", async () => {
    const harness = makeMessagingHarness();
    await harness.call(
      "messaging.grant_record",
      { agent: "lane", what: "x", until: "10m" },
      ORCH_TERMINAL,
    );
    harness.clock.advanceMs(11 * 60_000);

    const seen = await harness.call("orchestrators.status", {}, ORCH_TERMINAL);

    const lane = StatusOutputSchema.parse(recordOf(seen))
      .orchestrators.flatMap((orchestrator) => orchestrator.agents)
      .find((agent) => agent.name === "lane");
    expect(lane?.grants).toEqual([]);
  });

  test("locks that are held or waited for are listed with who and why", async () => {
    const harness = makeMessagingHarness();
    await harness.call("messaging.lock_acquire", PROD, AGENT_TERMINAL);
    await harness.call(
      "messaging.lock_acquire",
      { ...PROD, reason: "migrate" },
      API_TERMINAL,
    );

    const seen = await harness.call("orchestrators.status", {}, ORCH_TERMINAL);

    expect(StatusOutputSchema.parse(recordOf(seen)).orchestrators[0]?.locks).toEqual([
      {
        name: "prod",
        holder: {
          agent: "lane",
          reason: "deploy",
          expiresAt: harness.clock.nowMs() + 30 * 60_000,
        },
        queue: [{ agent: "api", reason: "migrate" }],
      },
    ]);
  });
});
