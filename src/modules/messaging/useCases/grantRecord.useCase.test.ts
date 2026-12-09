import { describe, expect, test } from "bun:test";

import {
  AGENT_ID,
  AGENT_TERMINAL,
  makeMessagingHarness,
  ORCH_ID,
  ORCH_TERMINAL,
} from "@/testing/fixtures/messaging.fixture.ts";

describe("the orchestrator records what an agent may do", () => {
  test("a grant is a record of the words, the scope and the end", async () => {
    const harness = makeMessagingHarness();

    const recorded = await harness.call(
      "messaging.grant_record",
      { agent: "lane", what: "deploy to stage", scope: "website, api only", until: "4h" },
      ORCH_TERMINAL,
    );

    expect(recorded).toMatchObject({
      ok: true,
      value: {
        grant: {
          agent: "lane",
          agentId: AGENT_ID,
          orchestrator: "billing",
          what: "deploy to stage",
          scope: "website, api only",
          until: harness.clock.nowMs() + 4 * 3_600_000,
        },
      },
    });
    expect(
      harness.grants.active(harness.clock.nowMs(), { orchestratorId: ORCH_ID }),
    ).toHaveLength(1);
  });

  test("scope and until are optional", async () => {
    const harness = makeMessagingHarness();

    const recorded = await harness.call(
      "messaging.grant_record",
      { agent: "api", what: "write to the prod DB" },
      ORCH_TERMINAL,
    );

    expect(recorded).toMatchObject({
      ok: true,
      value: { grant: { agent: "api", scope: null, until: null } },
    });
  });

  test("only an orchestrator may say what an agent may do: not an agent, not the user's terminal", async () => {
    const harness = makeMessagingHarness();
    const input = { agent: "lane", what: "deploy to prod" };

    const byAgent = await harness.call("messaging.grant_record", input, AGENT_TERMINAL);
    const byPerson = await harness.call("messaging.grant_record", input, null);

    expect([byAgent, byPerson].map((r) => (r.ok ? "ok" : r.error.code))).toEqual([
      "forbidden",
      "forbidden",
    ]);
    expect(harness.grants.active(harness.clock.nowMs(), {})).toEqual([]);
  });

  test("the agent must be one of the orchestrator's own, alive; and until must be ahead", async () => {
    const harness = makeMessagingHarness();

    const other = await harness.call(
      "messaging.grant_record",
      { agent: "writer", what: "x" },
      ORCH_TERMINAL,
    );
    const unknown = await harness.call(
      "messaging.grant_record",
      { agent: "nobody", what: "x" },
      ORCH_TERMINAL,
    );
    const past = await harness.call(
      "messaging.grant_record",
      { agent: "lane", what: "x", until: "2020-01-01T00:00:00Z" },
      ORCH_TERMINAL,
    );
    const garbled = await harness.call(
      "messaging.grant_record",
      { agent: "lane", what: "x", until: "later" },
      ORCH_TERMINAL,
    );

    expect(
      [other, unknown, past, garbled].map((r) => (r.ok ? "ok" : r.error.code)),
    ).toEqual(["not_found", "not_found", "invalid_input", "invalid_input"]);
  });
});
