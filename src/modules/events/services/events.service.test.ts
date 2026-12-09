import { describe, expect, test } from "bun:test";

import type { CallerIdentity } from "@/core/types/context.typedefs.ts";
import { AppendService, QueueEventRepository } from "@/modules/journal/index.ts";
import {
  type EventsHarness,
  makeEventsHarness,
  PERSON_TERMINAL,
  QUESTION_BLOCKS,
  recordOf,
} from "@/testing/fixtures/events.fixture.ts";
import {
  makeMessagingHarness,
  type MessagingHarness,
} from "@/testing/fixtures/messaging.fixture.ts";
import {
  AGENT_ID,
  AGENT_TERMINAL,
  ORCH_TERMINAL,
} from "@/testing/fixtures/signals.fixture.ts";

import { type Draft, EventsService } from "./events.service.ts";

function serviceAs(harness: EventsHarness, terminalId: string | null): EventsService {
  const caller: CallerIdentity = {
    scope: terminalId === null ? "person" : "agent",
    terminalId,
  };
  return new EventsService({ ...harness.ctx, caller });
}

const PERMISSION: Draft = {
  kind: "permission",
  priority: 1,
  title: "Bash: rm -rf build",
  line: "ag-1 wants to run Bash",
  blocks: [{ type: "code", lang: "sh", text: "rm -rf build" }],
  dedupeKey: "perm-1",
  permission: {
    toolName: "Bash",
    toolInput: { command: "rm -rf build" },
    suggestions: [],
  },
};

describe("who is calling", () => {
  test("terminal ownership decides the role, not the connection's scope", () => {
    const harness = makeEventsHarness();

    expect(serviceAs(harness, AGENT_TERMINAL).caller()).toEqual({
      role: "agent",
      orchestratorId: "or-1",
      agentId: "ag-1",
      terminalId: AGENT_TERMINAL,
    });
    expect(serviceAs(harness, ORCH_TERMINAL).caller()).toEqual({
      role: "orchestrator",
      orchestratorId: "or-1",
      terminalId: ORCH_TERMINAL,
    });
    expect(serviceAs(harness, "t-unknown").caller()).toEqual({ role: "person" });
    expect(serviceAs(harness, PERSON_TERMINAL).caller()).toEqual({ role: "person" });
  });

  test("an agent may close only its own events, the user any, an orchestrator its own agents'", async () => {
    const harness = makeEventsHarness();
    const id = await harness.raise();
    const event = harness.events.byId(id);
    if (event === null) throw new Error("the event was not raised");

    expect(serviceAs(harness, AGENT_TERMINAL).mayClose(event)).toBe(true);
    expect(serviceAs(harness, ORCH_TERMINAL).mayClose(event)).toBe(true);
    expect(serviceAs(harness, PERSON_TERMINAL).mayClose(event)).toBe(true);
    expect(
      serviceAs(harness, AGENT_TERMINAL).mayClose({ ...event, agentId: "ag-9" }),
    ).toBe(false);
    expect(
      serviceAs(harness, ORCH_TERMINAL).mayClose({ ...event, orchestratorId: "or-9" }),
    ).toBe(false);
  });

  test("an orchestrator cannot act on another orchestrator's event", async () => {
    const harness = makeEventsHarness();
    const id = await harness.raise();
    new AppendService(harness.ctx).append(
      {
        type: "OrchestratorRegistered",
        orchestratorId: "or-9",
        name: "other",
        terminalId: "t-9",
      },
      "test",
    );
    harness.database.exec("UPDATE queue_events SET orch_id = 'or-9'");

    const acting = serviceAs(harness, ORCH_TERMINAL).actable("orch answer", id);

    expect(acting).toEqual({
      ok: false,
      error: {
        code: "forbidden",
        message: `event ${id} belongs to another orchestrator`,
      },
    });
  });
});

describe("two events held the agent", () => {
  test("it is let out only when the last one that waits on a person ends", async () => {
    const harness = makeEventsHarness();
    const first = await harness.raise({ dedupeKey: "a" });
    const second = await harness.raise({ dedupeKey: "b" });
    const service = serviceAs(harness, PERSON_TERMINAL);

    service.resolve(harness.events.byId(first)!, "person", "done");
    const afterFirst = harness.agentState();
    service.resolve(harness.events.byId(second)!, "person", "done");

    expect(afterFirst).toBe("waiting_person");
    expect(harness.agentState()).toBe("working");
  });

  test("a general note raised meanwhile never holds it", async () => {
    const harness = makeEventsHarness();
    const question = await harness.raise({ dedupeKey: "a" });
    await harness.raise({
      kind: "general",
      title: "n",
      blocks: [{ type: "text", text: "x" }],
      dedupeKey: "g",
    });

    serviceAs(harness, PERSON_TERMINAL).resolve(
      harness.events.byId(question)!,
      "person",
      "x",
    );

    expect(harness.agentState()).toBe("working");
  });
});

describe("an event raised by a hook", () => {
  test("it is marked as the hook's and deduplicated by its key; the prompt itself holds the agent", () => {
    const harness = makeEventsHarness();
    const service = serviceAs(harness, AGENT_TERMINAL);
    const raiser = service.raiser("test");
    if (!raiser.ok) throw new Error(raiser.error.message);

    const first = service.createByHook(raiser.value, PERMISSION);
    const again = service.createByHook(raiser.value, PERMISSION);

    expect(first.deduped).toBe(false);
    expect(first.event).toMatchObject({
      kind: "permission",
      createdBy: "hook",
      state: "open",
    });
    expect(first.event.permission).toEqual(PERMISSION.permission);
    expect(again).toMatchObject({ deduped: true, event: { id: first.event.id } });
    expect(harness.agentState()).toBe("working");
  });

  test("expiring it lets the agent go and a second expiry changes nothing", () => {
    const harness = makeEventsHarness();
    const service = serviceAs(harness, AGENT_TERMINAL);
    const raiser = service.raiser("test");
    if (!raiser.ok) throw new Error(raiser.error.message);
    const { event } = service.createByHook(raiser.value, PERMISSION);

    const expired = service.expire(event, "hook", "the prompt went away");
    const again = service.expire(expired, "hook", "later");

    expect(expired).toMatchObject({
      state: "expired",
      resolution: { by: "hook", reason: "the prompt went away" },
    });
    expect(again).toBe(expired);
    expect(harness.agentState()).toBe("working");
  });
});

describe("where an event shows its source", () => {
  test("by the names of its orchestrator and agent, or the ids when they are gone", async () => {
    const harness = makeEventsHarness();
    const id = await harness.raise();
    const event = harness.events.byId(id);
    if (event === null) throw new Error("the event was not raised");
    const service = serviceAs(harness, PERSON_TERMINAL);

    expect(service.sourceOf(event)).toEqual({ orchestrator: "billing", agent: "lane" });
    expect(
      service.sourceOf({ ...event, orchestratorId: "or-9", agentId: "ag-9" }),
    ).toEqual({
      orchestrator: "or-9",
      agent: "ag-9",
    });
    expect(service.sourceOf({ ...event, agentId: null })).toEqual({
      orchestrator: "billing",
      agent: null,
    });
  });
});

async function raiseAsLane(h: MessagingHarness): Promise<string> {
  const created = await h.call(
    "events.create",
    { kind: "question", title: "Which database?", blocks: QUESTION_BLOCKS },
    AGENT_TERMINAL,
  );
  return String(recordOf(created)["id"]);
}

function askWakes(h: MessagingHarness): readonly string[] {
  return h.wakes().filter((wake) => wake.startsWith("ask_on_gone_agent"));
}

describe("an Ask on the event of an agent that is gone", () => {
  test("wakes the orchestrator once, is not queued for the dead terminal, and the reply lands in the thread", async () => {
    const h = makeMessagingHarness();
    const id = await raiseAsLane(h);
    await h.call("agents.release", { agent: AGENT_ID }, null);

    await h.call("queue.ask", { id, text: "what does B cost?" }, null);

    expect(askWakes(h)).toHaveLength(1);
    expect(askWakes(h)[0]).toContain(
      `The user asks on ${id} (lane, released): what does B cost?`,
    );
    expect(askWakes(h)[0]).toContain("orch_event_ask_reply");
    const events = new QueueEventRepository(h.ctx);
    expect(events.byId(id)?.asks[0]?.deliveredAt).not.toBeNull();
    expect(new EventsService(h.ctx).rerouteStranded()).toBe(0);
    await h.dispatch();
    expect(askWakes(h)).toHaveLength(1);

    const reply = await h.call(
      "events.ask_reply",
      { id, text: "B costs one more service" },
      ORCH_TERMINAL,
    );
    await h.call("queue.ask", { id, text: "and A?" }, null);

    expect(reply).toMatchObject({ ok: true, value: { id, askId: "m2" } });
    expect(events.byId(id)?.asks.map((ask) => `${ask.from}>${ask.to}`)).toEqual([
      "person>agent",
      "orchestrator>person",
      "person>agent",
    ]);
    expect(askWakes(h)).toHaveLength(2);
  });

  test("an Ask for a live agent is typed to it and wakes nobody", async () => {
    const h = makeMessagingHarness();
    const id = await raiseAsLane(h);

    await h.call("queue.ask", { id, text: "what does B cost?" }, null);

    expect(askWakes(h)).toEqual([]);
    expect(new QueueEventRepository(h.ctx).byId(id)?.asks[0]?.deliveredAt).toBeNull();
  });

  test("an Ask queued before the agent left is sent to the orchestrator at boot, once", async () => {
    const h = makeMessagingHarness();
    const id = await raiseAsLane(h);
    await h.call("queue.ask", { id, text: "what does B cost?" }, null);
    new AppendService(h.ctx).append({ type: "AgentReleased", agentId: AGENT_ID }, "test");
    const events = new EventsService(h.ctx);

    const first = events.rerouteStranded();
    const second = events.rerouteStranded();

    expect([first, second]).toEqual([1, 0]);
    expect(askWakes(h)).toHaveLength(1);
    expect(new QueueEventRepository(h.ctx).byId(id)?.asks[0]?.deliveredAt).not.toBeNull();
  });

  test("a delivery to a gone agent hands its unread Ask to the orchestrator instead of dropping it", async () => {
    const h = makeMessagingHarness();
    const id = await raiseAsLane(h);
    await h.call("queue.ask", { id, text: "what does B cost?" }, null);
    new AppendService(h.ctx).append(
      { type: "AgentClosed", agentId: AGENT_ID, archivePath: null },
      "test",
    );

    await h.dispatch();

    expect(askWakes(h)).toHaveLength(1);
    expect(askWakes(h)[0]).toContain("(lane, closed)");
  });
});
