import { describe, expect, test } from "bun:test";

import { AppendService } from "@/modules/journal/index.ts";
import {
  makeEventsHarness,
  PERSON_TERMINAL,
  QUESTION_BLOCKS,
  recordOf,
} from "@/testing/fixtures/events.fixture.ts";
import { AGENT_TERMINAL, ORCH_TERMINAL } from "@/testing/fixtures/signals.fixture.ts";

test("the owner changes the title, line and priority, and the version moves on", async () => {
  const harness = makeEventsHarness();
  const id = await harness.raise();
  const before = harness.events.byId(id)?.version;

  const updated = await harness.call(
    "events.update",
    {
      id,
      title: "Which store for the queue?",
      line: "Now blocks two lanes.",
      priority: 1,
    },
    AGENT_TERMINAL,
  );

  expect(updated).toMatchObject({ ok: true, value: { id, state: "open", priority: 1 } });
  expect(harness.events.byId(id)).toMatchObject({
    title: "Which store for the queue?",
    line: "Now blocks two lanes.",
    priority: 1,
  });
  expect(harness.events.byId(id)?.version).toBe((before ?? 0) + 1);
});

test("new blocks are held to the kind's rules and to the image store", async () => {
  const harness = makeEventsHarness();
  const id = await harness.raise();

  const noOptions = await harness.call(
    "events.update",
    { id, blocks: QUESTION_BLOCKS.slice(0, 1) },
    AGENT_TERMINAL,
  );
  const noImage = await harness.call(
    "events.update",
    {
      id,
      blocks: [
        ...QUESTION_BLOCKS,
        { type: "image", imageId: "0123456789abcdef.png", caption: "x" },
      ],
    },
    AGENT_TERMINAL,
  );
  const fine = await harness.call(
    "events.update",
    { id, blocks: [...QUESTION_BLOCKS, { type: "text", text: "more" }] },
    AGENT_TERMINAL,
  );

  expect(noOptions.ok ? "" : noOptions.error.message).toContain("missing: options");
  expect(noImage.ok ? "" : noImage.error.message).toContain("is not in the store");
  expect(fine.ok).toBe(true);
  expect(harness.events.byId(id)?.blocks).toHaveLength(3);
});

test("an update with nothing to change is refused, and so is one on another agent's event or an answered one", async () => {
  const harness = makeEventsHarness();
  const id = await harness.raise();

  const empty = await harness.call("events.update", { id }, AGENT_TERMINAL);
  const byPerson = await harness.call(
    "events.update",
    { id, title: "x" },
    PERSON_TERMINAL,
  );
  await harness.call("queue.answer", { id, text: "A" }, PERSON_TERMINAL);
  const late = await harness.call("events.update", { id, title: "x" }, AGENT_TERMINAL);

  expect(empty.ok).toBe(false);
  expect(byPerson.ok ? "" : byPerson.error.code).toBe("forbidden");
  expect(late).toEqual({
    ok: false,
    error: { code: "conflict", message: `event ${id} is already answered` },
  });
});

test("an update resets the age the stale timer counts from", async () => {
  const harness = makeEventsHarness();
  const id = await harness.raise();
  harness.clock.advanceMs(60 * 3_600_000);
  await harness.call("events.update", { id, line: "still wanted" }, AGENT_TERMINAL);

  harness.clock.advanceMs(20 * 3_600_000);
  await harness.call("events.list", {}, PERSON_TERMINAL);
  const eighty = harness.events.byId(id)?.state;
  harness.clock.advanceMs(60 * 3_600_000);
  await harness.call("events.list", {}, PERSON_TERMINAL);

  expect(eighty).toBe("open");
  expect(harness.events.byId(id)?.state).toBe("stale");
});

async function handedBack(
  harness: ReturnType<typeof makeEventsHarness>,
): Promise<string> {
  const id = await harness.raise();
  await harness.call(
    "queue.ask",
    { id, text: "look into it", handBack: true },
    PERSON_TERMINAL,
  );
  return id;
}

describe("an orchestrator re-asking an event of one of its agents", () => {
  test("it may when the event is handed back, even after the agent is gone; the event waits on the user again", async () => {
    const harness = makeEventsHarness();
    const id = await handedBack(harness);
    const released = await harness.call(
      "agents.release",
      { agent: "ag-1", orchestrator: "billing" },
      ORCH_TERMINAL,
    );

    const reasked = await harness.call(
      "events.update",
      { id, line: "B is cheaper once the volume is known" },
      ORCH_TERMINAL,
    );

    expect(released.ok).toBe(true);
    expect(harness.agentState()).toBe("released");
    expect(reasked).toMatchObject({ ok: true, value: { id, state: "open" } });
    expect(harness.events.byId(id)).toMatchObject({
      state: "open",
      line: "B is cheaper once the volume is known",
      pings: 0,
    });
  });

  test("it may not while the event is open or answered: those are the agent's to change", async () => {
    const harness = makeEventsHarness();
    const id = await harness.raise();

    const whileOpen = await harness.call(
      "events.update",
      { id, title: "x" },
      ORCH_TERMINAL,
    );

    expect(whileOpen).toEqual({
      ok: false,
      error: { code: "forbidden", message: `event ${id} is not yours` },
    });
  });

  test("it may not touch a handed-back event of another orchestrator's agent", async () => {
    const harness = makeEventsHarness();
    const appender = new AppendService(harness.ctx);
    appender.append(
      {
        type: "OrchestratorRegistered",
        orchestratorId: "or-2",
        name: "kin",
        terminalId: "t-orch2",
      },
      "test",
    );
    appender.append(
      {
        type: "AgentAdopted",
        agentId: "ag-2",
        orchestratorId: "or-2",
        name: "other",
        terminalId: "t-agent2",
        startsAs: "working",
      },
      "test",
    );
    const created = await harness.call(
      "events.create",
      { kind: "question", title: "Theirs", blocks: QUESTION_BLOCKS },
      "t-agent2",
    );
    const id = String(recordOf(created)["id"]);
    await harness.call(
      "queue.ask",
      { id, text: "look into it", handBack: true },
      PERSON_TERMINAL,
    );

    const reasked = await harness.call(
      "events.update",
      { id, title: "x" },
      ORCH_TERMINAL,
    );

    expect(harness.events.byId(id)?.state).toBe("handed_back");
    expect(reasked.ok ? "" : reasked.error.code).toBe("forbidden");
  });

  test("an agent still cannot re-ask another agent's handed-back event", async () => {
    const harness = makeEventsHarness();
    const id = await handedBack(harness);
    new AppendService(harness.ctx).append(
      {
        type: "AgentAdopted",
        agentId: "ag-3",
        orchestratorId: "or-1",
        name: "peer",
        terminalId: "t-peer",
        startsAs: "working",
      },
      "test",
    );

    const reasked = await harness.call("events.update", { id, title: "x" }, "t-peer");

    expect(reasked.ok ? "" : reasked.error.code).toBe("forbidden");
  });
});
