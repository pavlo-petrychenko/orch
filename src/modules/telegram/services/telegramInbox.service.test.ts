import { describe, expect, test } from "bun:test";

import type { JsonValue } from "@/core/types/json.typedefs.ts";
import { AppendService } from "@/modules/journal/index.ts";
import { TelegramMessageRepository } from "@/modules/telegram/repositories/telegramMessage.repository.ts";
import type { TelegramMessageKind } from "@/modules/telegram/types/telegram.typedefs.ts";
import { makeTelegramHttpFake } from "@/testing/fakes/telegramHttp.fake.ts";
import { makeEventsHarness, recordOf } from "@/testing/fixtures/events.fixture.ts";
import { configFrom } from "@/testing/fixtures/journal.fixture.ts";
import { AGENT_TERMINAL, ORCH_ID } from "@/testing/fixtures/signals.fixture.ts";

import { TelegramInboxService } from "./telegramInbox.service.ts";

const CHAT = 4242;
const PING = 31;
const REPING = 32;
const CONFIRM = 33;
const THREAD = 34;
const SYSTEM = 35;
const SUMMARY = 36;
const KEEP_OPEN_MS = 600_000;

function setup() {
  const telegramHttp = makeTelegramHttpFake();
  const harness = makeEventsHarness(
    configFrom({ telegram: { chat_id: CHAT, token_file: "/t/token" } }),
    { telegramHttp },
  );
  const messages = new TelegramMessageRepository(harness.ctx);
  const remember = (
    messageId: number,
    kind: TelegramMessageKind,
    eventId: string | null,
    html = `<b>message ${messageId}</b>`,
    detail: string | null = null,
  ) =>
    messages.record({
      messageId,
      kind,
      eventId,
      orchestratorId: eventId === null ? null : ORCH_ID,
      html,
      detail,
      createdAt: harness.clock.nowMs(),
    });
  /** The messages orch would have sent about one event. */
  const inChat = (eventId: string) => {
    remember(PING, "event", eventId, "<b>the ping</b>");
    remember(REPING, "event", eventId, "<b>the re-ping</b>");
    remember(CONFIRM, "confirm", eventId, "✓ Answered: earlier", "earlier");
    remember(THREAD, "ask", eventId, "<b>thread</b>");
  };
  remember(SYSTEM, "system", null, "⚙️ orch · not answering");
  messages.record({
    messageId: SYSTEM,
    kind: "system",
    eventId: null,
    orchestratorId: ORCH_ID,
    html: "⚙️ orch · not answering",
    detail: null,
    createdAt: harness.clock.nowMs(),
  });
  remember(SUMMARY, "system", null, "⚙️ orch · 2 items");
  return {
    ...harness,
    telegramHttp,
    messages,
    inChat,
    inbox: new TelegramInboxService(harness.ctx),
  };
}

function reply(text: string, repliedTo: number | null, chat = CHAT): JsonValue {
  const message = { message_id: 90, chat: { id: chat }, text };
  return {
    update_id: 1,
    message:
      repliedTo === null
        ? message
        : { ...message, reply_to_message: { message_id: repliedTo } },
  };
}

function press(data: string, messageId = PING, chat = CHAT): JsonValue {
  return {
    update_id: 2,
    callback_query: {
      id: "cb1",
      data,
      message: { message_id: messageId, chat: { id: chat } },
    },
  };
}

describe("a reply is the answer", () => {
  test("a plain reply to the event's message answers it as the user, and orch confirms as a reply with one button", async () => {
    const { inbox, raise, inChat, events, telegramHttp, messages } = setup();
    const id = await raise();
    inChat(id);

    const applied = await inbox.apply(reply("ideally one number for both", PING));

    expect(applied).toBe(true);
    expect(events.byId(id)).toMatchObject({
      state: "answered",
      answer: { by: "person", text: "ideally one number for both" },
    });
    expect(telegramHttp.messages).toEqual([
      {
        chatId: String(CHAT),
        html: "✓ Answered: ideally one number for both",
        replyTo: 90,
        keyboard: [[{ text: "↩ Keep open instead", callbackData: "k" }]],
      },
    ]);
    expect(messages.byId(1)).toMatchObject({
      kind: "confirm",
      eventId: id,
      detail: "ideally one number for both",
    });
  });

  test("a reply to a re-ping or to a confirmation maps to the same event", async () => {
    const { inbox, raise, inChat, events } = setup();
    const first = await raise();
    inChat(first);
    const second = await raise();
    inChat(second);

    const viaReping = await inbox.apply(reply("from the re-ping", REPING));

    expect(viaReping).toBe(true);
    expect(events.byId(second)?.answer?.text).toBe("from the re-ping");
    expect(events.byId(first)?.state).toBe("open");
  });

  test("a reply to the confirmation of an answer reaches its event, and is refused when that event is done", async () => {
    const { inbox, raise, inChat, call, telegramHttp } = setup();
    const id = await raise();
    inChat(id);
    await call("events.resolve", { id }, null);

    const applied = await inbox.apply(reply("one more thing", CONFIRM));

    expect(applied).toBe(false);
    expect(telegramHttp.messages[0]?.html).toBe(`✗ event ${id} is already resolved`);
  });

  test("keep open: still works for older use, silently: the answer is handed back and no button is offered", async () => {
    const { inbox, raise, inChat, events, telegramHttp } = setup();
    const id = await raise();
    inChat(id);

    await inbox.apply(reply("Keep open: compare the cost first", PING));

    expect(events.byId(id)?.answer).toMatchObject({
      text: "compare the cost first",
      keepOpen: true,
    });
    expect(telegramHttp.messages[0]).toEqual({
      chatId: String(CHAT),
      html: "✓ Answered, kept open: compare the cost first",
      replyTo: 90,
    });
  });

  test("the words are escaped in the confirmation", async () => {
    const { inbox, raise, inChat, telegramHttp } = setup();
    const id = await raise();
    inChat(id);

    await inbox.apply(reply("use <b>both</b> & go", PING));

    expect(telegramHttp.messages[0]?.html).toBe(
      "✓ Answered: use &lt;b&gt;both&lt;/b&gt; &amp; go",
    );
  });
});

describe("a button answers, and the message shows it", () => {
  test("an option button answers with it, takes the keyboard off the message and adds what was chosen", async () => {
    const { inbox, raise, inChat, events, telegramHttp, messages } = setup();
    const id = await raise();
    inChat(id);

    const applied = await inbox.apply(press(`a:${id}:B`));

    expect(applied).toBe(true);
    expect(events.byId(id)?.answer).toMatchObject({ option: "B", by: "person" });
    expect(telegramHttp.acknowledged).toEqual([["cb1", "answered: B"]]);
    expect(telegramHttp.edits).toEqual([
      { messageId: PING, html: "<b>the ping</b>\n\n✓ You chose: B", keyboard: [] },
    ]);
    expect(messages.byId(PING)?.html).toBe("<b>the ping</b>\n\n✓ You chose: B");
    expect(telegramHttp.messages).toEqual([]);
  });

  test("an action button of its kind is shown by its label", async () => {
    const { inbox, call, inChat, telegramHttp, events, clock } = setup();
    const created = await call(
      "events.create",
      {
        kind: "manual_action",
        title: "Rotate the key",
        blocks: [
          { type: "text", text: "only you can" },
          { type: "bullets", items: ["open the console"] },
        ],
      },
      AGENT_TERMINAL,
    );
    const id = String(recordOf(created)["id"]);
    inChat(id);
    clock.advanceMs(1000);

    await inbox.apply(press(`a:${id}:cannot`));

    expect(events.byId(id)?.answer?.action).toBe("cannot");
    expect(telegramHttp.edits[0]?.html).toEndWith("✓ You chose: Can't");
  });

  test("the Changes button of a review only asks for words, and answers nothing", async () => {
    const { inbox, raise, inChat, events, telegramHttp } = setup();
    const id = await raise();
    inChat(id);

    const applied = await inbox.apply(press(`a:${id}:changes`));

    expect(applied).toBe(false);
    expect(events.byId(id)?.state).toBe("open");
    expect(telegramHttp.acknowledged).toEqual([
      ["cb1", "Reply to this message with what to change"],
    ]);
    expect(telegramHttp.edits).toEqual([]);
  });

  test("a button of an event that is closed ends its spinner and says so on the message", async () => {
    const { inbox, raise, inChat, call, telegramHttp } = setup();
    const id = await raise();
    inChat(id);
    await call("events.resolve", { id }, null);

    const applied = await inbox.apply(press(`a:${id}:A`));

    expect(applied).toBe(false);
    expect(telegramHttp.acknowledged).toEqual([
      ["cb1", `event ${id} is already resolved`],
    ]);
    expect(telegramHttp.edits).toEqual([
      {
        messageId: PING,
        html: `<b>the ping</b>\n\n✗ event ${id} is already resolved`,
        keyboard: [],
      },
    ]);
  });

  test("a button on a message orch has no text for is answered with a line instead of an edit", async () => {
    const { inbox, raise, events, telegramHttp } = setup();
    const id = await raise();

    await inbox.apply(press(`a:${id}:A`, 77));

    expect(events.byId(id)?.state).toBe("answered");
    expect(telegramHttp.edits).toEqual([]);
    expect(telegramHttp.messages[0]).toMatchObject({
      html: "✓ Answered: A",
      replyTo: 77,
    });
  });
});

async function answered(words = "go on with the first") {
  const rig = setup();
  const id = await rig.raise();
  rig.inChat(id);
  await rig.inbox.apply(reply(words, PING));
  rig.clock.advanceMs(1000);
  return { ...rig, id, confirmation: rig.telegramHttp.messages.length };
}

describe("keep open is a button", () => {
  test("before the answer is delivered it becomes keep-open with the same words, and the button goes", async () => {
    const { inbox, id, confirmation, events, telegramHttp } = await answered();

    const applied = await inbox.apply(press("k", confirmation));

    expect(applied).toBe(true);
    expect(events.byId(id)).toMatchObject({
      state: "answered",
      answer: { text: "go on with the first", keepOpen: true, deliveredAt: null },
    });
    expect(telegramHttp.acknowledged.at(-1)).toEqual(["cb1", "kept open"]);
    expect(telegramHttp.edits.at(-1)).toEqual({
      messageId: confirmation,
      html: "✓ Answered, kept open: go on with the first",
      keyboard: [],
    });
  });

  test("the kept-open answer hands the event back once it is delivered to the agent", async () => {
    const { inbox, id, confirmation, events, ctx } = await answered();
    await inbox.apply(press("k", confirmation));

    new AppendService(ctx).append(
      { type: "AnswerDelivered", eventId: id, via: "wait" },
      "t",
    );

    expect(events.byId(id)).toMatchObject({ state: "handed_back" });
  });

  test("after delivery it tells the agent, as a message from the user, to keep the event open", async () => {
    const { inbox, id, confirmation, ctx, database, telegramHttp } = await answered();
    new AppendService(ctx).append(
      { type: "AnswerDelivered", eventId: id, via: "wait" },
      "t",
    );

    const applied = await inbox.apply(press("k", confirmation));

    expect(applied).toBe(true);
    expect(
      database.query<{ from_name: string; to_name: string; text: string; route: string }>(
        "SELECT from_name, to_name, text, route FROM messages",
        [],
      ),
    ).toEqual([
      {
        from_name: "The user",
        to_name: "lane",
        text: "keep this open, it needs work first: Which database?",
        route: "direct",
      },
    ]);
    expect(telegramHttp.edits.at(-1)).toEqual({
      messageId: confirmation,
      html: "✓ Answered, the agent was told to keep it open: go on with the first",
      keyboard: [],
    });
  });

  test("it works for 10 minutes and not a second longer", async () => {
    const { inbox, id, confirmation, clock, events, telegramHttp } = await answered();
    clock.advanceMs(KEEP_OPEN_MS);

    const applied = await inbox.apply(press("k", confirmation));

    expect(applied).toBe(false);
    expect(events.byId(id)?.answer?.keepOpen).toBeUndefined();
    expect(telegramHttp.acknowledged.at(-1)?.[1]).toContain("too late");
    expect(telegramHttp.edits.at(-1)).toMatchObject({
      messageId: confirmation,
      keyboard: [],
    });
  });

  test("a second press changes nothing", async () => {
    const { inbox, confirmation, telegramHttp } = await answered();
    await inbox.apply(press("k", confirmation));

    const again = await inbox.apply(press("k", confirmation));

    expect(again).toBe(false);
    expect(telegramHttp.acknowledged.at(-1)?.[1]).toBe("already kept open");
  });
});

describe("a reply to something that is not an event", () => {
  test("a reply to a system message is sent to its orchestrator as a message from the user", async () => {
    const { inbox, wakes, telegramHttp, messages } = setup();

    const applied = await inbox.apply(reply("restart it please", SYSTEM));

    expect(applied).toBe(true);
    expect(wakes()).toEqual(["message | The user writes: restart it please"]);
    expect(telegramHttp.messages[0]).toEqual({
      chatId: String(CHAT),
      html: "✓ Sent to billing: restart it please",
      replyTo: 90,
    });
    expect(messages.byId(1)).toMatchObject({ kind: "system", orchestratorId: ORCH_ID });
  });

  test("a reply to a summary, to a message orch does not know, or to nothing is refused", async () => {
    const { inbox, telegramHttp, clock } = setup();

    await inbox.apply(reply("yes", SUMMARY));
    clock.advanceMs(1000);
    await inbox.apply(reply("hello", 999));
    clock.advanceMs(1000);
    await inbox.apply(reply("hello", null));

    expect(telegramHttp.messages.map((message) => message.html)).toEqual([
      "✗ that message is a summary; reply to the message of the event itself",
      "✗ I can only take replies to orch messages",
      "✗ I can only take replies to orch messages",
    ]);
  });

  test("a reply to a line of the Ask thread is a new Ask on the event, not an answer", async () => {
    const { inbox, raise, inChat, events, telegramHttp } = setup();
    const id = await raise();
    inChat(id);

    const applied = await inbox.apply(reply("and what does it cost?", THREAD));

    expect(applied).toBe(true);
    expect(events.byId(id)).toMatchObject({
      state: "open",
      asks: [{ from: "person", to: "agent", text: "and what does it cost?" }],
    });
    expect(telegramHttp.messages[0]).toEqual({
      chatId: String(CHAT),
      html: "✓ Asked: and what does it cost?",
      replyTo: 90,
    });
  });
});

describe("what is not for orch", () => {
  test("a message or a button from another chat changes nothing and gets no reply", async () => {
    const { inbox, raise, inChat, events, telegramHttp } = setup();
    const id = await raise();
    inChat(id);

    const message = await inbox.apply(reply("yes", PING, 999));
    const button = await inbox.apply(press(`a:${id}:A`, PING, 999));

    expect([message, button]).toEqual([false, false]);
    expect(events.byId(id)?.state).toBe("open");
    expect(telegramHttp.messages).toEqual([]);
    expect(telegramHttp.acknowledged).toEqual([]);
  });

  test("it answers as the user even when the daemon runs from an agent's terminal", async () => {
    const { ctx, raise, inChat, events } = setup();
    const id = await raise();
    inChat(id);
    const fromAgentTerminal = new TelegramInboxService({
      ...ctx,
      caller: { scope: "agent", terminalId: AGENT_TERMINAL },
    });

    const applied = await fromAgentTerminal.apply(press(`a:${id}:A`));

    expect(applied).toBe(true);
    expect(events.byId(id)?.answer?.by).toBe("person");
  });

  test("an update orch cannot read is skipped without a word", async () => {
    const { inbox, telegramHttp } = setup();

    const applied = await inbox.apply({ hello: "world" });

    expect(applied).toBe(false);
    expect(telegramHttp.messages).toEqual([]);
  });

  test("a line the rate limit holds back goes out once the wait is over", async () => {
    const { inbox, raise, inChat, telegramHttp, clock } = setup();
    const id = await raise();
    inChat(id);
    await inbox.apply(reply("first", PING));

    const second = inbox.apply(reply("hello", null));
    await Bun.sleep(0);
    const beforeWait = telegramHttp.messages.length;
    clock.advanceMs(1000);
    await second;

    expect(beforeWait).toBe(1);
    expect(telegramHttp.messages.map((message) => message.html)).toEqual([
      "✓ Answered: first",
      "✗ I can only take replies to orch messages",
    ]);
  });
});
