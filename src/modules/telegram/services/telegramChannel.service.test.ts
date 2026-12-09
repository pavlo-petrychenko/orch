import { describe, expect, test } from "bun:test";

import type { JsonRecord } from "@/core/types/json.typedefs.ts";
import type { TelegramError } from "@/gateways/telegramHttp/telegramHttp.typedefs.ts";
import { AppendService } from "@/modules/journal/index.ts";
import {
  type ChannelHandler,
  type ChannelResult,
  DispatcherService,
  type OutboxRow,
} from "@/modules/outbox/index.ts";
import { TelegramMessageRepository } from "@/modules/telegram/repositories/telegramMessage.repository.ts";
import { TelegramInboxService } from "@/modules/telegram/services/telegramInbox.service.ts";
import { makeTelegramHttpFake } from "@/testing/fakes/telegramHttp.fake.ts";
import { makeEventsHarness, PERSON_TERMINAL } from "@/testing/fixtures/events.fixture.ts";
import {
  configFrom,
  makeJournalHarness,
  T0,
} from "@/testing/fixtures/journal.fixture.ts";

import { TelegramChannelService } from "./telegramChannel.service.ts";

function row(id: string, name: string, wakeCount: number): OutboxRow {
  return {
    id,
    channel: "telegram",
    target: "default",
    payload: {
      kind: "not_answering",
      orchestratorId: "o1",
      name,
      wakeCount,
      oldestAt: T0 - 360_000,
    },
    attempts: 0,
    nextAt: T0,
  };
}

function setup(chatId: number | null = 42) {
  const harness = makeJournalHarness(
    configFrom(chatId === null ? {} : { telegram: { chat_id: chatId } }),
  );
  return { ...harness, channel: new TelegramChannelService(harness.ctx) };
}

const OPTION_BLOCKS = [
  { type: "text", text: "x" },
  {
    type: "options",
    items: [
      { key: "A", label: "SQLite", detail: "d", rec: true },
      { key: "B", label: "Postgres", detail: "d" },
    ],
  },
];

type EventOptions = {
  readonly eventId?: string;
  readonly kind?: "question" | "permission";
  readonly blocks?: JsonRecord[];
};

function addEvent(
  harness: ReturnType<typeof setup>,
  priority: 1 | 3,
  options: EventOptions,
): void {
  new AppendService(harness.ctx).append(
    {
      type: "EventCreated",
      eventId: options.eventId ?? "ev1",
      kind: options.kind ?? "question",
      priority,
      title: "Which?",
      line: "pick one",
      blocks: options.blocks ?? [{ type: "text", text: "x" }],
      orchestratorId: "o1",
      agentId: null,
      terminalId: "t1",
      createdBy: "orchestrator",
      dedupeKey: null,
      permission: null,
    },
    "t",
  );
}

function raise(
  harness: ReturnType<typeof setup>,
  priority: 1 | 3 = 1,
  options: EventOptions = {},
): void {
  new AppendService(harness.ctx).append(
    {
      type: "OrchestratorRegistered",
      orchestratorId: "o1",
      name: "main",
      terminalId: null,
    },
    "t",
  );
  addEvent(harness, priority, options);
}

function askRow(askId = "m1"): OutboxRow {
  return {
    id: "k",
    channel: "telegram",
    target: "default",
    payload: { kind: "ask_reply", eventId: "ev1", askId },
    attempts: 0,
    nextAt: T0,
  };
}

function ask(harness: ReturnType<typeof setup>, from: "agent" | "orchestrator"): void {
  new AppendService(harness.ctx).append(
    {
      type: "EventAsked",
      eventId: "ev1",
      message: {
        id: "m1",
        from,
        to: "person",
        text: "I checked both.\nOne is enough.",
      },
    },
    "t",
  );
}

async function pinged(harness: ReturnType<typeof setup>): Promise<void> {
  await harness.channel.deliver([
    {
      id: "p",
      channel: "telegram",
      target: "default",
      payload: {
        kind: "event_ping",
        eventId: "ev1",
        eventKind: "question",
        priority: 1,
        title: "Which?",
        line: "x",
        orchestratorId: "o1",
        agentId: null,
        pingNo: 1,
        createdAt: T0,
      },
      attempts: 0,
      nextAt: T0,
    },
  ]);
  harness.clock.advanceMs(1000);
}

describe("TelegramChannelService", () => {
  test("every row is a message of its own, in order, and the one the limiter holds back waits", async () => {
    const { channel, telegramHttp, ctx } = setup();

    const result = await channel.deliver([row("a", "billing", 2), row("b", "kin<1>", 1)]);

    expect(result).toEqual({
      kind: "each",
      outcomes: [{ kind: "sent" }, { kind: "defer", untilMs: T0 + 1000 }],
    });
    expect(telegramHttp.messages.map((message) => message.html)).toEqual([
      [
        "⚙️ orch · orchestrator billing is not answering for 6 min",
        "2 wakes are waiting for it.",
        "<i>Reply to write to billing</i>",
      ].join("\n"),
    ]);
    expect(new TelegramMessageRepository(ctx).byId(1)).toMatchObject({
      kind: "system",
      eventId: null,
      orchestratorId: "o1",
    });
  });

  test("the rows after a held-back one wait as long, and each sent row is recorded under its own message id", async () => {
    const { channel, telegramHttp, clock, ctx } = setup();
    await channel.deliver([row("a", "billing", 1)]);
    clock.advanceMs(1000);
    telegramHttp.failNext({
      kind: "rate_limited",
      message: "429",
      retryAfterSeconds: 9,
    });

    const result = await channel.deliver([
      row("b", "kin", 1),
      row("c", "billing", 1),
      row("d", "billing", 1),
    ]);

    expect(result).toEqual({
      kind: "each",
      outcomes: [
        { kind: "retry", error: "429", notBeforeMs: T0 + 1000 + 9000 },
        { kind: "defer", untilMs: T0 + 1000 + 9000 },
        { kind: "defer", untilMs: T0 + 1000 + 9000 },
      ],
    });
    expect(new TelegramMessageRepository(ctx).byId(1)).not.toBeNull();
    expect(new TelegramMessageRepository(ctx).byId(2)).toBeNull();
  });

  test("throttled defers, a 429 or network error retries, a refusal fails", async () => {
    const { channel, telegramHttp } = setup();
    const fail = (error: TelegramError) => {
      telegramHttp.failNext(error);
      return channel.deliver([row("a", "billing", 1)]);
    };

    const limited = await fail({
      kind: "rate_limited",
      message: "429",
      retryAfterSeconds: 9,
    });
    const throttled = await channel.deliver([row("a", "billing", 1)]);

    expect(limited).toEqual({
      kind: "each",
      outcomes: [{ kind: "retry", error: "429", notBeforeMs: T0 + 9000 }],
    });
    expect(throttled).toEqual({
      kind: "each",
      outcomes: [{ kind: "defer", untilMs: T0 + 9000 }],
    });
  });

  test("no chat configured fails at once; an unreadable payload fails", async () => {
    const { channel } = setup(null);

    expect(await channel.deliver([row("a", "billing", 1)])).toEqual({
      kind: "each",
      outcomes: [{ kind: "fail", error: "telegram.chat_id is not set in config.toml" }],
    });
    expect(
      await channel.deliver([{ ...row("a", "billing", 1), payload: { kind: "other" } }]),
    ).toEqual({
      kind: "each",
      outcomes: [{ kind: "fail", error: "no telegram payload could be read" }],
    });
  });

  test("network and refusal outcomes once the limiter allows a send", async () => {
    const { channel, telegramHttp, clock } = setup();
    telegramHttp.failNext({ kind: "network", message: "down", retryAfterSeconds: null });
    const network = await channel.deliver([row("a", "billing", 1)]);
    clock.advanceMs(1000);
    telegramHttp.failNext({
      kind: "rejected",
      message: "chat not found",
      retryAfterSeconds: null,
    });
    const refused = await channel.deliver([row("a", "billing", 1)]);

    expect(network).toEqual({
      kind: "each",
      outcomes: [{ kind: "retry", error: "down", notBeforeMs: null }],
    });
    expect(refused).toEqual({
      kind: "each",
      outcomes: [{ kind: "fail", error: "chat not found" }],
    });
  });

  describe("queue events", () => {
    const ping = {
      kind: "event_ping",
      eventId: "ev1",
      eventKind: "question",
      priority: 1,
      title: "Which?",
      line: "pick one",
      orchestratorId: "o1",
      agentId: null,
      pingNo: 1,
      createdAt: T0,
    };

    function pingRow(pingNo = 1, eventId = "ev1"): OutboxRow {
      return {
        id: `p${pingNo}`,
        channel: "telegram",
        target: "default",
        payload: { ...ping, pingNo, eventId },
        attempts: 0,
        nextAt: T0,
      };
    }

    const sent: ChannelResult = { kind: "each", outcomes: [{ kind: "sent" }] };

    test("golden: a ping is one message with the kind, title, source, wait, context, options and hint", async () => {
      const harness = setup();
      raise(harness, 1, { blocks: OPTION_BLOCKS });
      harness.clock.advanceMs(2 * 3_600_000);

      const outcome = await harness.channel.deliver([pingRow()]);

      expect(outcome).toEqual(sent);
      expect(harness.telegramHttp.messages[0]?.html).toBe(
        [
          "❓ Question · P1",
          "<b>Which?</b>",
          "<i>main · waiting 2h</i>",
          "",
          "x",
          "",
          "<b>A</b> — SQLite ⭐",
          "<b>B</b> — Postgres",
          "",
          "<i>Reply to answer in your own words</i>",
          "<code>ev1</code>",
        ].join("\n"),
      );
    });

    test("the message of an event is recorded, so a reply to it maps to the event", async () => {
      const harness = setup();
      raise(harness);
      const messages = new TelegramMessageRepository(harness.ctx);

      await harness.channel.deliver([pingRow()]);

      expect(messages.byId(1)).toMatchObject({
        kind: "event",
        eventId: "ev1",
        orchestratorId: "o1",
      });
      expect(messages.byId(1)?.html).toBe(harness.telegramHttp.messages[0]?.html ?? "");
    });

    test("a re-ping is the same event message again with the wait on top, and its own message id", async () => {
      const harness = setup();
      raise(harness);
      harness.clock.advanceMs(6 * 3_600_000);
      const messages = new TelegramMessageRepository(harness.ctx);

      await harness.channel.deliver([pingRow(1)]);
      harness.clock.advanceMs(1000);
      await harness.channel.deliver([pingRow(2)]);

      expect(harness.telegramHttp.messages[1]?.html).toStartWith(
        "⏰ Still waiting · 6h\n❓ Question · P1\n<b>Which?</b>\n<i>main</i>",
      );
      expect(messages.latestOfEvent("ev1", "event")?.messageId).toBe(2);
      expect(messages.byId(1)?.eventId).toBe("ev1");
    });

    test("an event with options has a button per option; an event without has none", async () => {
      const harness = setup();
      raise(harness, 1, { blocks: OPTION_BLOCKS });
      addEvent(harness, 1, { eventId: "ev2" });

      await harness.channel.deliver([pingRow()]);
      harness.clock.advanceMs(1000);
      await harness.channel.deliver([pingRow(1, "ev2")]);

      expect(harness.telegramHttp.messages[0]?.keyboard).toEqual([
        [{ text: "A — SQLite", callbackData: "a:ev1:A" }],
        [{ text: "B — Postgres", callbackData: "a:ev1:B" }],
      ]);
      expect(harness.telegramHttp.messages[1]?.keyboard).toBeUndefined();
    });

    test("a permission ping has no buttons and says where to decide", async () => {
      const harness = setup();
      raise(harness, 1, { kind: "permission", blocks: OPTION_BLOCKS });

      await harness.channel.deliver([
        { ...pingRow(), payload: { ...ping, eventKind: "permission" } },
      ]);

      expect(harness.telegramHttp.messages[0]?.keyboard).toBeUndefined();
      expect(harness.telegramHttp.messages[0]?.html).toContain(
        "<i>Allow or deny it in the orch queue</i>",
      );
    });

    test("a ping for an event that was answered meanwhile is dropped, not sent", async () => {
      const harness = setup();
      raise(harness);
      new AppendService(harness.ctx).append(
        {
          type: "EventAnswered",
          eventId: "ev1",
          answer: { action: "answer", option: "A", text: null, by: "person" },
        },
        "t",
      );

      const outcome = await harness.channel.deliver([pingRow()]);

      expect(outcome).toEqual({
        kind: "each",
        outcomes: [{ kind: "drop", reason: "the event was answered" }],
      });
      expect(harness.telegramHttp.messages).toEqual([]);
    });

    test("the digest lists the open P3 events without ids, and a reply to it names nothing", async () => {
      const harness = setup();
      raise(harness, 3);

      const outcome = await harness.channel.deliver([
        {
          id: "d",
          channel: "telegram",
          target: "default",
          payload: {
            kind: "digest",
            day: "2026-12-08",
            total: 1,
            items: [
              {
                eventId: "ev1",
                eventKind: "question",
                title: "Which?",
                orchestratorId: "o1",
                agentId: "gone",
                createdAt: T0,
              },
            ],
          },
          attempts: 0,
          nextAt: T0,
        },
      ]);

      expect(outcome).toEqual(sent);
      expect(harness.telegramHttp.messages[0]?.html).toBe(
        "⚙️ orch · 1 item can wait for you\n• Which? <i>main › gone · <1m</i>",
      );
      expect(new TelegramMessageRepository(harness.ctx).byId(1)).toMatchObject({
        kind: "system",
        eventId: null,
        orchestratorId: null,
      });
    });
  });

  describe("the Ask thread", () => {
    test("golden: an orchestrator's words on the thread are sent as a reply to the event's message, with its buttons", async () => {
      const harness = setup();
      raise(harness, 1, { blocks: OPTION_BLOCKS });
      await pinged(harness);
      ask(harness, "orchestrator");

      const outcome = await harness.channel.deliver([askRow()]);

      expect(outcome).toEqual({ kind: "each", outcomes: [{ kind: "sent" }] });
      expect(harness.telegramHttp.messages[1]).toMatchObject({
        html: [
          "💬 <b>main</b>:",
          "<blockquote>I checked both.\nOne is enough.</blockquote>",
          "<i>Reply to continue the thread · use buttons to answer</i>",
        ].join("\n"),
        replyTo: 1,
        keyboard: [
          [{ text: "A — SQLite", callbackData: "a:ev1:A" }],
          [{ text: "B — Postgres", callbackData: "a:ev1:B" }],
        ],
      });
      expect(new TelegramMessageRepository(harness.ctx).byId(2)).toMatchObject({
        kind: "ask",
        eventId: "ev1",
      });
    });

    test("an agent's words are named by orchestrator and agent, and no buttons means no mention of them", async () => {
      const harness = setup();
      raise(harness);
      await pinged(harness);
      ask(harness, "agent");

      await harness.channel.deliver([askRow()]);

      expect(harness.telegramHttp.messages[1]?.html).toStartWith("💬 <b>main</b>:");
      expect(harness.telegramHttp.messages[1]?.html).toEndWith(
        "<i>Reply to continue the thread</i>",
      );
      expect(harness.telegramHttp.messages[1]?.keyboard).toBeUndefined();
    });

    test("an event that never reached the chat, or a chat that is not set, gets no message", async () => {
      const unsent = setup();
      raise(unsent);
      ask(unsent, "agent");
      const noChat = setup(null);
      raise(noChat);
      ask(noChat, "agent");

      expect(await unsent.channel.deliver([askRow()])).toEqual({
        kind: "each",
        outcomes: [{ kind: "drop", reason: "the event was never sent to telegram" }],
      });
      expect(await noChat.channel.deliver([askRow()])).toEqual({
        kind: "each",
        outcomes: [{ kind: "drop", reason: "no telegram chat, or the event is gone" }],
      });
      expect(unsent.telegramHttp.messages).toEqual([]);
    });
  });
});

const MINUTE = 60_000;

function rig() {
  const telegramHttp = makeTelegramHttpFake();
  const harness = makeEventsHarness(configFrom({ telegram: { chat_id: 42 } }), {
    telegramHttp,
  });
  const dispatcher = new DispatcherService(harness.ctx).use(
    new Map<string, ChannelHandler>([
      ["telegram", new TelegramChannelService(harness.ctx)],
    ]),
  );
  const settle = async () => {
    await harness.call("events.list", {}, PERSON_TERMINAL);
    await dispatcher.dispatchDue();
  };
  return { ...harness, telegramHttp, settle };
}

describe("the P1 timer, from the event to the message", () => {
  test("an unanswered P1 reaches Telegram once, at p1_after_min and not a second earlier", async () => {
    const { raise: raiseEvent, clock, settle, telegramHttp } = rig();
    await raiseEvent({ priority: 1, title: "orch M3 test" });

    clock.advanceMs(15 * MINUTE - 1000);
    await settle();
    const early = telegramHttp.messages.length;
    clock.advanceMs(1000);
    await settle();
    await settle();

    expect(early).toBe(0);
    expect(telegramHttp.messages).toHaveLength(1);
    expect(telegramHttp.messages[0]?.html).toContain("<b>orch M3 test</b>");
  });

  test("a reply to the message that came out of the timer answers that event, with no id typed", async () => {
    const { raise: raiseEvent, clock, settle, telegramHttp, events, ctx } = rig();
    const id = await raiseEvent({ priority: 1 });
    await raiseEvent({ priority: 1, title: "another one" });
    clock.advanceMs(15 * MINUTE);
    await settle();
    clock.advanceMs(1000);
    await settle();
    clock.advanceMs(1000);

    await new TelegramInboxService(ctx).apply({
      update_id: 5,
      message: {
        message_id: 50,
        chat: { id: 42 },
        text: "take the first",
        reply_to_message: {
          message_id:
            new TelegramMessageRepository(ctx).latestOfEvent(id, "event")?.messageId ?? 0,
        },
      },
    });

    expect(telegramHttp.messages).toHaveLength(3);
    expect(telegramHttp.messages[2]?.replyTo).toBe(50);
    expect(events.byId(id)).toMatchObject({
      state: "answered",
      answer: { text: "take the first", by: "person" },
    });
  });

  test("an event answered before the time is never pinged", async () => {
    const { raise: raiseEvent, call, clock, settle, telegramHttp } = rig();
    const id = await raiseEvent({ priority: 1 });
    await call("queue.answer", { id, text: "A" }, PERSON_TERMINAL);

    clock.advanceMs(20 * MINUTE);
    await settle();

    expect(telegramHttp.messages).toEqual([]);
  });

  test("a P3 is not pinged at all, however old it gets", async () => {
    const { raise: raiseEvent, clock, settle, telegramHttp } = rig();
    await raiseEvent({ priority: 3 });

    clock.advanceMs(10 * 60 * MINUTE);
    await settle();

    expect(telegramHttp.messages).toEqual([]);
  });
});
