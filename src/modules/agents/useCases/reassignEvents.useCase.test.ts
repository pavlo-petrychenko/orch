import { describe, expect, test } from "bun:test";

import { AppendService, QueueEventRepository } from "@/modules/journal/index.ts";
import { QUESTION_BLOCKS, recordOf } from "@/testing/fixtures/events.fixture.ts";
import { makePlansHarness, type PlansHarness } from "@/testing/fixtures/plans.fixture.ts";
import {
  AGENT_ID,
  AGENT_TERMINAL,
  ORCH_ID,
  ORCH_TERMINAL,
} from "@/testing/fixtures/signals.fixture.ts";

async function raise(h: PlansHarness): Promise<string> {
  const created = await h.call(
    "events.create",
    { kind: "question", title: "Which database?", blocks: QUESTION_BLOCKS },
    AGENT_TERMINAL,
  );
  return String(recordOf(created)["id"]);
}

/** What an adoption did before it moved events: the agent left, and a new one took its terminal. */
async function adoptedBeforeTheFix(h: PlansHarness): Promise<string> {
  const appender = new AppendService(h.ctx);
  appender.append({ type: "AgentReleased", agentId: AGENT_ID }, "test");
  appender.append(
    {
      type: "AgentAdopted",
      agentId: "ag-9",
      orchestratorId: ORCH_ID,
      name: "lane-again",
      terminalId: AGENT_TERMINAL,
      startsAs: "working",
    },
    "test",
  );
  return "ag-9";
}

describe("orch admin reassign-events", () => {
  test("moves the events of an adoption that happened before, by id or by name; again it moves none", async () => {
    const h = await makePlansHarness();
    const open = await raise(h);
    const next = await adoptedBeforeTheFix(h);
    expect(new QueueEventRepository(h.ctx).byId(open)?.agentId).toBe(AGENT_ID);

    const first = await h.call(
      "agents.reassignEvents",
      { from: AGENT_ID, to: "lane-again" },
      null,
    );
    const second = await h.call(
      "agents.reassignEvents",
      { from: "lane", to: next },
      null,
    );

    expect(first).toMatchObject({
      ok: true,
      value: { moved: 1, from: "lane", to: "lane-again" },
    });
    expect(second).toMatchObject({ ok: true, value: { moved: 0 } });
    expect(new QueueEventRepository(h.ctx).byId(open)?.agentId).toBe(next);
  });

  test("refuses a live source, two orchestrators and unknown agents", async () => {
    const h = await makePlansHarness();
    const next = await adoptedBeforeTheFix(h);
    new AppendService(h.ctx).append(
      {
        type: "OrchestratorRegistered",
        orchestratorId: "or-2",
        name: "other",
        terminalId: "t-orch2",
      },
      "test",
    );
    new AppendService(h.ctx).append(
      {
        type: "AgentAdopted",
        agentId: "ag-8",
        orchestratorId: "or-2",
        name: "foreign",
        terminalId: "t-foreign",
        startsAs: "working",
      },
      "test",
    );
    const code = async (from: string, to: string) => {
      const result = await h.call("agents.reassignEvents", { from, to }, null);
      return result.ok ? "ok" : result.error.code;
    };

    expect(
      await Promise.all([
        code(next, AGENT_ID),
        code(AGENT_ID, "ag-8"),
        code(AGENT_ID, "nobody"),
        code("nobody", next),
      ]),
    ).toEqual(["conflict", "conflict", "not_found", "not_found"]);
  });

  test("only a person may run it", async () => {
    const h = await makePlansHarness();
    await adoptedBeforeTheFix(h);

    const asAgent = await h.call(
      "agents.reassignEvents",
      { from: AGENT_ID, to: "ag-9" },
      ORCH_TERMINAL,
    );

    expect(asAgent.ok).toBe(false);
  });
});
