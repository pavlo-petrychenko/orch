import { describe, expect, test } from "bun:test";

import { blockStop } from "@/modules/gates/index.ts";
import { AgentRepository } from "@/modules/journal/index.ts";
import { DispatcherService, type ChannelHandler } from "@/modules/outbox/index.ts";
import { makeLoggerFake } from "@/testing/fakes/logger.fake.ts";
import {
  makeEventsHarness,
  PERSON_TERMINAL,
  recordOf,
} from "@/testing/fixtures/events.fixture.ts";
import { AGENT_TERMINAL, ORCH_TERMINAL } from "@/testing/fixtures/signals.fixture.ts";

import { EventDeliveryService } from "./eventDelivery.service.ts";

const ANSWER_A = (id: string) =>
  `orch: the user answered event ${id} ("Which database?"): chose A (SQLite). Carry on from there.`;

function rig() {
  const logger = makeLoggerFake();
  const harness = makeEventsHarness(undefined, { logger });
  const agents = new AgentRepository(harness.ctx);
  const delivery = new EventDeliveryService(harness.ctx);
  const dispatcher = new DispatcherService(harness.ctx).use(
    new Map<string, ChannelHandler>([["deliver_message", delivery]]),
  );
  harness.herdrCore.setStatus(AGENT_TERMINAL, "done");
  harness.herdrCore.setStatus(ORCH_TERMINAL, "done");
  return {
    ...harness,
    logger,
    agents,
    delivery,
    dispatch: () => dispatcher.dispatchDue(),
  };
}

describe("an answer reaches an agent at rest", () => {
  test("it is typed into the terminal, once, and marked delivered as typed", async () => {
    const { raise, call, hook, dispatch, herdrCore, events } = rig();
    const id = await raise();
    await hook("Stop", {});

    await call("queue.answer", { id, text: "A use sqlite" }, PERSON_TERMINAL);
    await dispatch();
    await dispatch();

    expect(herdrCore.sent).toEqual([
      {
        terminalId: AGENT_TERMINAL,
        text: `orch: the user answered event ${id} ("Which database?"): chose A (SQLite): use sqlite. Carry on from there.`,
      },
    ]);
    expect(events.byId(id)?.answer).toMatchObject({ via: "typed" });
  });

  test("a terminal that is busy is left alone; its next Stop hands the answer over, so it is not typed as well", async () => {
    const { raise, call, hook, dispatch, herdrCore, clock, events } = rig();
    const id = await raise();
    await call("queue.answer", { id, text: "A" }, PERSON_TERMINAL);

    await dispatch();
    const whileBusy = herdrCore.sent.length;
    await call("agents.status_set", { state: "done", note: "waiting" }, AGENT_TERMINAL);
    const stop = await hook("Stop", {});
    clock.advanceMs(60_000);
    await dispatch();

    expect(whileBusy).toBe(0);
    expect(stop).toEqual(blockStop(ANSWER_A(id)));
    expect(herdrCore.sent).toHaveLength(0);
    expect(events.byId(id)?.answer?.via).toBe("stop");
  });

  test("the typed answer comes back as the agent's prompt without reading as the user at the keyboard", async () => {
    const { raise, call, hook, dispatch, herdrCore, agents } = rig();
    const id = await raise();
    await hook("Stop", {});
    await call("queue.answer", { id, text: "A use sqlite" }, PERSON_TERMINAL);
    await dispatch();

    await hook("UserPromptSubmit", { prompt: herdrCore.sent[0]?.text ?? "" });
    const afterOrch = agents.byId("ag-1")?.personActiveUntil;
    await hook("UserPromptSubmit", { prompt: "and also check the index" });

    expect(afterOrch).toBeNull();
    expect(agents.byId("ag-1")?.personActiveUntil).not.toBeNull();
  });

  test("a status Herdr refuses to send to is a deferral, not a failure", async () => {
    const { raise, call, hook, dispatch, herdrCore } = rig();
    const id = await raise();
    await hook("Stop", {});
    herdrCore.setStatus(AGENT_TERMINAL, "working");
    await call("queue.answer", { id, text: "A" }, PERSON_TERMINAL);

    await dispatch();

    expect(herdrCore.sent).toHaveLength(0);
  });
});

describe("an agent that is in event_wait takes its answer there", () => {
  test("nothing is typed while a wait is open, and the wait's result marks it delivered", async () => {
    const { raise, call, hook, dispatch, herdrCore, events } = rig();
    const id = await raise();
    await hook("Stop", {});
    const waiting = call("events.wait", { id, timeout: 600 }, AGENT_TERMINAL);
    await Bun.sleep(0);

    await call("queue.answer", { id, text: "A" }, PERSON_TERMINAL);
    await waiting;
    await dispatch();

    expect(herdrCore.sent).toHaveLength(0);
    expect(events.byId(id)?.answer?.via).toBe("wait");
  });
});

describe("the next Stop hands over what was not typed", () => {
  test("takeForStop returns the answer as one reason and marks it delivered by stop", async () => {
    const { raise, call, delivery, events } = rig();
    const id = await raise();
    await call("queue.answer", { id, text: "A" }, PERSON_TERMINAL);

    const reason = delivery.takeForStop("agent:ag-1");
    const second = delivery.takeForStop("agent:ag-1");

    expect(reason).toBe(
      `orch: the user answered event ${id} ("Which database?"): chose A (SQLite). Carry on from there.`,
    );
    expect(second).toBeNull();
    expect(events.byId(id)?.answer?.via).toBe("stop");
  });

  test("a question from the user and a removed event are handed over too", async () => {
    const { raise, call, delivery, clock } = rig();
    const asked = await raise({ dedupeKey: "a" });
    const removed = await raise({ dedupeKey: "b" });
    await call("queue.ask", { id: asked, text: "what does B cost?" }, PERSON_TERMINAL);
    clock.advanceMs(70 * 3_600_000);
    await call("events.update", { id: asked, line: "still wanted" }, AGENT_TERMINAL);
    clock.advanceMs(3 * 3_600_000);
    await call("events.list", {}, PERSON_TERMINAL);
    clock.advanceMs(5 * 3_600_000);
    await call("events.list", {}, PERSON_TERMINAL);

    const reason = delivery.takeForStop("agent:ag-1") ?? "";

    expect(reason).toContain(`the user asks on event ${asked}`);
    expect(reason).toContain(
      `Reply by calling orch_event_ask_reply {"id": "${asked}", "text": "..."}, or run in Bash: /opt/orch/bin/orch ask-reply ${asked} "..." The event stays open.`,
    );
    expect(reason).toContain(
      `event ${removed} ("Which database?") was removed because the user did not answer in time`,
    );
  });
});

describe("a question typed to a session with no orch tools names the shell command", () => {
  test("the binary is the one the install recorded, by absolute path", async () => {
    const { raise, call, hook, dispatch, herdrCore, ctx } = rig();
    await ctx.gateways.fs.writeFile(
      ctx.paths.installRecord,
      JSON.stringify({
        version: 1,
        installedAt: 1,
        files: [
          {
            kind: "settings",
            added: {
              hooks: [{ event: "Stop", command: "/Users/p/.orch/bin/orch hook Stop" }],
              permissions: [],
              mcpServers: [],
            },
          },
        ],
      }),
    );
    const id = await raise();
    await hook("Stop", {});

    await call("queue.ask", { id, text: "which port?" }, PERSON_TERMINAL);
    await dispatch();

    expect(herdrCore.sent).toEqual([
      {
        terminalId: AGENT_TERMINAL,
        text: `orch: the user asks on event ${id} ("Which database?"): which port? Reply by calling orch_event_ask_reply {"id": "${id}", "text": "..."}, or run in Bash: /Users/p/.orch/bin/orch ask-reply ${id} "..." The event stays open.`,
      },
    ]);
  });
});

describe("the Stop hook carries the answer", () => {
  test("it comes before the turn-end declaration the agent still owes", async () => {
    const { raise, call, hook } = rig();
    const id = await raise();
    await call("queue.answer", { id, text: "A" }, PERSON_TERMINAL);

    const first = await hook("Stop", {});
    const second = await hook("Stop", { stop_hook_active: true });

    expect(first).toEqual(blockStop(ANSWER_A(id)));
    expect(second).toBeNull();
  });

  test("a replayed Stop leaves the answer for the real one", async () => {
    const { raise, call, hook, events } = rig();
    const id = await raise();
    await call("queue.answer", { id, text: "A" }, PERSON_TERMINAL);

    const replayed = await hook("Stop", {}, AGENT_TERMINAL, true);

    expect(replayed).toBeNull();
    expect(events.byId(id)?.answer?.deliveredAt).toBeNull();
  });

  test("an orchestrator's Stop carries the answer to its own question", async () => {
    const { call, hook } = rig();
    const created = await call(
      "events.create",
      {
        kind: "question",
        title: "Merge order?",
        blocks: [
          { type: "text", text: "two PRs touch the same file" },
          {
            type: "options",
            items: [
              { key: "A", label: "first", detail: "x" },
              { key: "B", label: "second", detail: "y" },
            ],
          },
        ],
      },
      ORCH_TERMINAL,
    );
    const id = String(recordOf(created)["id"]);
    await call("queue.answer", { id, text: "B" }, PERSON_TERMINAL);

    const stop = await hook("Stop", {}, ORCH_TERMINAL);

    expect(stop).toEqual(
      blockStop(
        `orch: the user answered event ${id} ("Merge order?"): chose B (second). Carry on from there.`,
      ),
    );
  });
});

describe("a message for an orchestrator", () => {
  test("an event with no agent answers into the orchestrator's own terminal", async () => {
    const { call, hook, dispatch, herdrCore, recorded } = (() => {
      const base = rig();
      return { ...base, recorded: base.herdrCore.sent };
    })();
    const created = await call(
      "events.create",
      {
        kind: "question",
        title: "Merge order?",
        blocks: [
          { type: "text", text: "two PRs touch the same file" },
          {
            type: "options",
            items: [
              { key: "A", label: "first", detail: "x" },
              { key: "B", label: "second", detail: "y" },
            ],
          },
        ],
      },
      ORCH_TERMINAL,
    );
    const id = String(recordOf(created)["id"]);
    await hook("Stop", {}, ORCH_TERMINAL);

    await call("queue.answer", { id, text: "B" }, PERSON_TERMINAL);
    await dispatch();

    expect(recorded).toHaveLength(1);
    expect(herdrCore.sent[0]?.terminalId).toBe(ORCH_TERMINAL);
  });
});

describe("a message nobody can receive", () => {
  test("the rows are dropped when the agent is gone", async () => {
    const { raise, call, dispatch, database, herdrCore } = rig();
    const id = await raise();
    await call("queue.answer", { id, text: "A" }, PERSON_TERMINAL);
    database.exec("UPDATE agents SET state = 'released'");

    await dispatch();

    expect(herdrCore.sent).toHaveLength(0);
    expect(
      database.query(
        "SELECT * FROM outbox WHERE sent_at IS NULL AND dropped_at IS NULL",
        [],
      ),
    ).toHaveLength(0);
  });
});

describe("an agent whose last turn ended with a task in the background", () => {
  const BACKGROUND = "1 MCP task still running";

  test("Herdr says working for the background MCP task: the answer is typed after the Stop", async () => {
    const { raise, call, hook, dispatch, herdrCore, events } = rig();
    const id = await raise();
    await hook("Stop", {});
    herdrCore.setTerminal(AGENT_TERMINAL, { status: "working", statusMsg: BACKGROUND });

    await call("queue.answer", { id, text: "A" }, PERSON_TERMINAL);
    await dispatch();

    expect(herdrCore.sent.map((sent) => sent.terminalId)).toEqual([AGENT_TERMINAL]);
    expect(events.byId(id)?.answer?.via).toBe("typed");
  });

  test("a turn that began after the Stop is busy, whatever Herdr says", async () => {
    const { raise, call, hook, dispatch, herdrCore } = rig();
    const id = await raise();
    await hook("Stop", {});
    await hook("UserPromptSubmit", { prompt: "carry on" });
    herdrCore.setTerminal(AGENT_TERMINAL, { status: "working", statusMsg: BACKGROUND });

    await call("queue.answer", { id, text: "A" }, PERSON_TERMINAL);
    await dispatch();

    expect(herdrCore.sent).toHaveLength(0);
  });
});

async function stuck() {
  const harness = rig();
  const id = await harness.raise();
  await harness.hook("Stop", {});
  await harness.hook("UserPromptSubmit", { prompt: "carry on" });
  await harness.call("queue.answer", { id, text: "A" }, PERSON_TERMINAL);
  return { ...harness, id };
}

/** Dispatches once per tick for `minutes`, as the daemon's loop would. */
async function waitFor(
  rigged: Awaited<ReturnType<typeof stuck>>,
  minutes: number,
): Promise<void> {
  const TICK = 5_000;
  const ticks = (minutes * 60_000) / TICK;
  const step = async (left: number): Promise<void> => {
    if (left === 0) return;
    await rigged.dispatch();
    rigged.clock.advanceMs(TICK);
    await step(left - 1);
  };
  await step(ticks);
}

describe("a message that cannot be typed for 10 minutes", () => {
  test("it warns once and wakes the agent's orchestrator once, with the reason", async () => {
    const rigged = await stuck();

    await waitFor(rigged, 9);
    const early = rigged.logger.entries.filter((entry) => entry.level === "warn");
    await waitFor(rigged, 6);
    await waitFor(rigged, 6);

    const warned = rigged.logger.entries.filter((entry) => entry.level === "warn");
    const wakes = rigged.wakes().filter((wake) => wake.startsWith("delivery_stuck"));
    expect(early).toEqual([]);
    expect(warned).toHaveLength(1);
    expect(warned[0]?.message).toContain("cannot deliver to");
    expect(wakes).toHaveLength(1);
    expect(wakes[0]).toMatch(
      /^delivery_stuck \| cannot deliver to \S+ for 10 min: .*not Stop/,
    );
    expect(rigged.herdrCore.sent).toHaveLength(0);
  });
});
