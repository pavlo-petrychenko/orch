import { describe, expect, test } from "bun:test";

import type { JsonRecord } from "@/core/types/json.typedefs.ts";
import {
  AgentRepository,
  AppendService,
  QueueEventRepository,
  RebuildService,
} from "@/modules/journal/index.ts";
import { QUESTION_BLOCKS, recordOf } from "@/testing/fixtures/events.fixture.ts";
import { makePlansHarness, type PlansHarness } from "@/testing/fixtures/plans.fixture.ts";
import {
  AGENT_ID,
  AGENT_TERMINAL,
  ORCH_ID,
  ORCH_TERMINAL,
} from "@/testing/fixtures/signals.fixture.ts";

async function raise(h: PlansHarness, input: JsonRecord = {}): Promise<string> {
  const created = await h.call(
    "events.create",
    { kind: "question", title: "Which database?", blocks: QUESTION_BLOCKS, ...input },
    AGENT_TERMINAL,
  );
  return String(recordOf(created)["id"]);
}

/** The agent leaves, and a new agent takes the same terminal; returns the new id. */
async function readopt(h: PlansHarness, name = "lane-again"): Promise<string> {
  await h.call("agents.release", { agent: AGENT_ID }, null);
  h.herdrCore.setTerminal(AGENT_TERMINAL, {});
  const adopted = await h.call(
    "agents.adopt",
    { terminal: AGENT_TERMINAL, orchestrator: "billing", name },
    null,
  );
  return String(recordOf(adopted)["agentId"]);
}

describe("a terminal that is adopted again", () => {
  test("takes the open events and Ask threads of the agent released from it", async () => {
    const h = await makePlansHarness();
    const open = await raise(h);
    const answered = await raise(h, { title: "Other" });
    const done = await raise(h, { title: "Done" });
    await h.call("queue.ask", { id: open, text: "what does B cost?" }, null);
    await h.call("queue.answer", { id: answered, text: "A" }, null);
    await h.call("events.resolve", { id: done }, null);

    const next = await readopt(h);

    const events = new QueueEventRepository(h.ctx);
    expect(events.byId(open)).toMatchObject({
      agentId: next,
      state: "open",
      asks: [{ id: "m1", from: "person", to: "agent", text: "what does B cost?" }],
    });
    expect(events.byId(answered)).toMatchObject({ agentId: next, state: "answered" });
    expect(events.byId(done)?.agentId).toBe(AGENT_ID);
    expect(new AgentRepository(h.ctx).byId(next)?.state).toBe("waiting_person");
    const reply = await h.call(
      "events.ask_reply",
      { id: open, text: "one more service" },
      AGENT_TERMINAL,
    );
    expect(reply).toMatchObject({ ok: true, value: { id: open, askId: "m2" } });
  });

  test("a rebuild from the log gives the same owner and the same rows", async () => {
    const h = await makePlansHarness();
    const open = await raise(h);
    const next = await readopt(h);

    new RebuildService(h.ctx).rebuild();

    expect(new QueueEventRepository(h.ctx).byId(open)?.agentId).toBe(next);
  });

  test("the Ask message nobody read is typed to the new agent, not the released one", async () => {
    const h = await makePlansHarness();
    const open = await raise(h);
    await h.call("queue.ask", { id: open, text: "what does B cost?" }, null);
    const next = await readopt(h);

    const targets = h.database
      .query<{ target: string }>(
        "SELECT target FROM outbox WHERE channel = 'deliver_message' ORDER BY id",
        [],
      )
      .map((row) => row.target);

    expect(targets).toHaveLength(2);
    expect(targets).toContain(`agent:${AGENT_ID}`);
    expect(targets.filter((target) => target !== `agent:${AGENT_ID}`)).toEqual([
      `agent:${next}`,
    ]);
  });

  test("another terminal's agent keeps its events", async () => {
    const h = await makePlansHarness();
    const open = await raise(h);
    h.herdrCore.setTerminal("t-other", {});

    await h.call("agents.release", { agent: AGENT_ID }, null);
    await h.call(
      "agents.adopt",
      { terminal: "t-other", orchestrator: "billing", name: "other" },
      null,
    );

    expect(new QueueEventRepository(h.ctx).byId(open)?.agentId).toBe(AGENT_ID);
  });

  test("the plan its terminal sent stays one event, now the new agent's", async () => {
    const h = await makePlansHarness();
    const review = h.review({ version: 1 });
    h.write("plan.submitted", { reviewId: review.reviewId, url: review.url });
    await h.poll();
    const [before] = h.events.live(null);

    const next = await readopt(h);
    await h.reconcile.run(false);
    h.write("plan.submitted", { reviewId: review.reviewId, url: review.url });
    await h.poll();

    expect(h.open()).toHaveLength(1);
    expect(h.events.live(null)[0]).toMatchObject({
      id: before?.id,
      agentId: next,
      dedupeKey: before?.dedupeKey,
    });
    expect(new AgentRepository(h.ctx).byId(next)?.state).toBe("waiting_person");
  });
});

describe("an agent that left and was not adopted again", () => {
  test("its open events stay, show it as released, and its orchestrator replies and resolves", async () => {
    const h = await makePlansHarness();
    const open = await raise(h);
    const other = await raise(h, { title: "Other" });
    await h.call("queue.ask", { id: open, text: "what does B cost?" }, null);
    await h.call("agents.release", { agent: AGENT_ID }, null);

    const shown = await h.call("events.show", { id: open }, null);
    const reply = await h.call(
      "events.ask_reply",
      { id: open, text: "B costs one service" },
      ORCH_TERMINAL,
    );
    const resolved = await h.call("events.resolve", { id: other }, ORCH_TERMINAL);

    expect(recordOf(shown)).toMatchObject({ event: { agent: "lane (released)" } });
    expect(reply).toMatchObject({ ok: true, value: { id: open } });
    expect(resolved).toMatchObject({
      ok: true,
      value: { state: "resolved", by: "orchestrator" },
    });
    expect(new QueueEventRepository(h.ctx).byId(open)?.asks.at(-1)).toMatchObject({
      from: "orchestrator",
      to: "person",
    });
  });

  test("another orchestrator's terminal may not reply, and an agent may not reply to a sibling's event", async () => {
    const h = await makePlansHarness();
    const open = await raise(h);
    await h.call("queue.ask", { id: open, text: "why?" }, null);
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
        agentId: "ag-2",
        orchestratorId: ORCH_ID,
        name: "api",
        terminalId: "t-api",
        startsAs: "working",
      },
      "test",
    );

    const foreign = await h.call("events.ask_reply", { id: open, text: "x" }, "t-orch2");
    const sibling = await h.call("events.ask_reply", { id: open, text: "x" }, "t-api");

    expect(foreign.ok ? "" : foreign.error.code).toBe("forbidden");
    expect(sibling.ok ? "" : sibling.error.code).toBe("forbidden");
  });
});
