import { describe, expect, test } from "bun:test";

import { AppendService } from "@/modules/journal/index.ts";
import { type ChannelHandler, DispatcherService } from "@/modules/outbox/index.ts";
import { TelegramChannelService } from "@/modules/telegram/index.ts";
import { TimerFiringService } from "@/modules/timers/index.ts";
import {
  configFrom,
  makeJournalHarness,
  T0,
} from "@/testing/fixtures/journal.fixture.ts";

import { WakeDeliveryService } from "./wakeDelivery.service.ts";
import { WakesService } from "./wakes.service.ts";

const SECOND = 1000;
const MINUTE = 60 * SECOND;

/** The daemon's moving parts without the loop: a registered orchestrator at rest in
 * terminal t1, and `runUntil`, which steps the clock one tick at a time and runs the
 * timers and the outbox after each step, as the loop would. */
function rig() {
  const harness = makeJournalHarness(configFrom({ telegram: { chat_id: 42 } }));
  const { ctx, clock, herdrCore, telegramHttp } = harness;
  const appender = new AppendService(ctx);
  appender.append(
    {
      type: "OrchestratorRegistered",
      orchestratorId: "o1",
      name: "billing",
      terminalId: "t1",
    },
    "t",
  );
  appender.append({ type: "TerminalAtRest", terminalId: "t1" }, "t");
  herdrCore.setStatus("t1", "done");
  const wakes = new WakesService(ctx);
  const timers = new TimerFiringService(ctx);
  const dispatcher = new DispatcherService(ctx).use(
    new Map<string, ChannelHandler>([
      ["wake", new WakeDeliveryService(ctx)],
      ["telegram", new TelegramChannelService(ctx)],
    ]),
  );
  const sendTimes: number[] = [];
  const pingTimes: number[] = [];
  const step = async () => {
    timers.fireDue();
    await dispatcher.dispatchDue();
    while (sendTimes.length < herdrCore.sent.length) sendTimes.push(clock.nowMs() - T0);
    while (pingTimes.length < telegramHttp.messages.length)
      pingTimes.push(clock.nowMs() - T0);
  };
  const runUntil = async (elapsedMs: number): Promise<void> => {
    await step();
    if (clock.nowMs() - T0 >= elapsedMs) return;
    clock.advanceMs(SECOND);
    await runUntil(elapsedMs);
  };
  return { ...harness, appender, wakes, runUntil, sendTimes, pingTimes };
}

describe("coalescing", () => {
  test("three wakes raised within 5 s go out as one send", async () => {
    const { wakes, clock, runUntil, herdrCore } = rig();

    wakes.raise("o1", "agent:a", 1, "a finished");
    clock.advanceMs(2 * SECOND);
    wakes.raise("o1", "agent:b", 1, "b failed");
    clock.advanceMs(2 * SECOND);
    wakes.raise("o1", "agent:c", 1, "c blocked");
    await runUntil(30 * SECOND);

    expect(herdrCore.sent).toHaveLength(1);
    expect(herdrCore.sent[0]?.text).toContain('{"ids":["wk-3","wk-4","wk-5"]}');
  });
});

describe("ackChain", () => {
  test("an orchestrator that never acks: sends at 0, 2, 4 min, Telegram at 6, resends every 15 with no new ping", async () => {
    const { wakes, runUntil, sendTimes, pingTimes, telegramHttp } = rig();

    wakes.raise("o1", "agent:a", 1, "a finished");
    await runUntil(40 * MINUTE);

    const firstSend = sendTimes[0] ?? 0;
    expect(firstSend).toBe(5 * SECOND);
    expect(sendTimes.map((at) => (at - firstSend) / MINUTE)).toEqual([0, 2, 4, 21, 36]);
    expect(pingTimes.map((at) => (at - firstSend) / MINUTE)).toEqual([6]);
    expect(telegramHttp.messages[0]).toEqual({
      chatId: "42",
      html: "⚙️ orch · orchestrator billing is not answering for 6 min\n1 wake is waiting for it.\n<i>Reply to write to billing</i>",
    });
  });

  test("an ack at 3 min cancels every resend and the Telegram ping", async () => {
    const { wakes, runUntil, sendTimes, pingTimes } = rig();

    const raised = wakes.raise("o1", "agent:a", 1, "a finished");
    await runUntil(3 * MINUTE);
    wakes.ack([raised?.wakeId ?? ""], "agent:wake_ack");
    await runUntil(40 * MINUTE);

    expect(sendTimes.map((at) => at / SECOND)).toEqual([5, 125]);
    expect(pingTimes).toEqual([]);
  });
});

describe("WakeDeliveryService", () => {
  test("a busy target is deferred, and the wake goes out once it is at rest", async () => {
    const { appender, wakes, runUntil, herdrCore, sendTimes } = rig();
    appender.append({ type: "TerminalBusy", terminalId: "t1" }, "hook");

    wakes.raise("o1", "agent:a", 1, "x");
    await runUntil(20 * SECOND);
    expect(herdrCore.sent).toEqual([]);
    appender.append({ type: "TerminalAtRest", terminalId: "t1" }, "hook");
    await runUntil(30 * SECOND);

    expect(sendTimes).toEqual([25 * SECOND]);
  });

  test("Herdr says working, or the terminal is gone: defer; a status mismatch on send: defer", async () => {
    const { wakes, runUntil, herdrCore, database } = rig();
    herdrCore.setStatus("t1", "working");

    wakes.raise("o1", "agent:a", 1, "x");
    await runUntil(6 * SECOND);
    herdrCore.setStatus("t1", "idle");
    herdrCore.failNextSend({ kind: "status_mismatch", message: "busy now" });
    await runUntil(11 * SECOND);

    expect(herdrCore.sent).toEqual([]);
    expect(database.query("SELECT attempts FROM outbox", [])).toEqual([{ attempts: 0 }]);
    await runUntil(16 * SECOND);
    expect(herdrCore.sent).toHaveLength(1);
  });

  test("a send that fails for another reason is retried with backoff", async () => {
    const { wakes, runUntil, herdrCore, database } = rig();
    herdrCore.failNextSend({ kind: "unreachable", message: "no core" });

    wakes.raise("o1", "agent:a", 1, "x");
    await runUntil(6 * SECOND);

    expect(database.query("SELECT attempts, last_error FROM outbox", [])).toEqual([
      { attempts: 1, last_error: "no core" },
    ]);
  });

  test("a batch whose wakes were all acked is dropped; an orchestrator with no terminal waits", async () => {
    const { appender, wakes, runUntil, herdrCore, database } = rig();
    appender.append(
      {
        type: "OrchestratorRegistered",
        orchestratorId: "o2",
        name: "kin",
        terminalId: null,
      },
      "t",
    );

    const raised = wakes.raise("o1", "agent:a", 1, "x");
    wakes.raise("o2", "agent:b", 1, "y");
    await runUntil(5 * SECOND);
    wakes.ack([raised?.wakeId ?? ""], "t");
    database.run("UPDATE outbox SET sent_at = NULL, next_at = 0 WHERE target = 'o1'", []);
    await runUntil(6 * SECOND);

    expect(herdrCore.sent).toHaveLength(1);
    expect(
      database.query(
        "SELECT target, dropped_at IS NOT NULL AS dropped, sent_at IS NULL AS unsent FROM outbox ORDER BY target",
        [],
      ),
    ).toEqual([
      { target: "o1", dropped: 1, unsent: 1 },
      { target: "o2", dropped: 0, unsent: 1 },
    ]);
  });
});

describe("WakeDeliveryService with a task in the background", () => {
  test("Herdr says working only for a background MCP task: the wake is typed after a Stop", async () => {
    const { wakes, runUntil, herdrCore } = rig();
    herdrCore.setTerminal("t1", {
      status: "working",
      statusMsg: "1 MCP task still running",
    });

    wakes.raise("o1", "agent:a", 1, "x");
    await runUntil(6 * SECOND);

    expect(herdrCore.sent).toHaveLength(1);
  });

  test("working after a UserPromptSubmit stays deferred", async () => {
    const { appender, wakes, runUntil, herdrCore } = rig();
    appender.append({ type: "TerminalBusy", terminalId: "t1" }, "hook");
    herdrCore.setTerminal("t1", {
      status: "working",
      statusMsg: "1 MCP task still running",
    });

    wakes.raise("o1", "agent:a", 1, "x");
    await runUntil(30 * SECOND);

    expect(herdrCore.sent).toEqual([]);
  });

  test("a wake that waits 10 min for its orchestrator is logged once", async () => {
    const { appender, wakes, runUntil, logger, herdrCore } = rig();
    appender.append({ type: "TerminalBusy", terminalId: "t1" }, "hook");

    wakes.raise("o1", "agent:a", 1, "x");
    await runUntil(12 * MINUTE);

    const warned = logger.entries.filter(
      (entry) =>
        entry.level === "warn" && entry.message.includes("cannot deliver to billing"),
    );
    expect(warned).toHaveLength(1);
    expect(herdrCore.sent).toEqual([]);
  });
});
