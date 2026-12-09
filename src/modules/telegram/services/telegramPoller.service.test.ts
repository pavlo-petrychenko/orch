import { describe, expect, test } from "bun:test";

import type { JsonValue } from "@/core/types/json.typedefs.ts";
import type { TelegramError } from "@/gateways/telegramHttp/telegramHttp.typedefs.ts";
import { TelegramOffsetRepository } from "@/modules/telegram/repositories/telegramOffset.repository.ts";
import { makeLoggerFake } from "@/testing/fakes/logger.fake.ts";
import { makeTelegramHttpFake } from "@/testing/fakes/telegramHttp.fake.ts";
import { makeEventsHarness } from "@/testing/fixtures/events.fixture.ts";
import { configFrom } from "@/testing/fixtures/journal.fixture.ts";

import { TelegramPollerService } from "./telegramPoller.service.ts";

const CHAT = 4242;
const TELEGRAM = { chat_id: CHAT, token_file: "/t/token" };

function setup(telegram: Record<string, JsonValue> = TELEGRAM) {
  const telegramHttp = makeTelegramHttpFake();
  const logger = makeLoggerFake();
  const harness = makeEventsHarness(configFrom({ telegram }), { telegramHttp, logger });
  return {
    ...harness,
    telegramHttp,
    logger,
    poller: new TelegramPollerService(harness.ctx),
    offsets: new TelegramOffsetRepository(harness.ctx),
  };
}

function button(updateId: number, eventId: string, key: string): JsonValue {
  return {
    update_id: updateId,
    callback_query: {
      id: `cb${updateId}`,
      data: `a:${eventId}:${key}`,
      message: { message_id: 3, chat: { id: CHAT } },
    },
  };
}

const NETWORK: TelegramError = {
  kind: "network",
  message: "no route",
  retryAfterSeconds: null,
};
const REJECTED: TelegramError = {
  kind: "rejected",
  message: "telegram 409: Conflict",
  retryAfterSeconds: null,
};
const NOT_ABORTED = new AbortController().signal;

async function pollTimes(
  poller: TelegramPollerService,
  times: number,
): Promise<number[]> {
  if (times === 0) return [];
  const wait = await poller.pollOnce(NOT_ABORTED, () => undefined);
  return [wait, ...(await pollTimes(poller, times - 1))];
}

function warnings(entries: readonly { level: string; message: string }[]): string[] {
  return entries.filter((entry) => entry.level === "warn").map((entry) => entry.message);
}

describe("TelegramPollerService", () => {
  test("an update is applied and the offset moves past it, so a restart asks for the next one", async () => {
    const { poller, offsets, raise, events, telegramHttp, ctx } = setup();
    const id = await raise();
    telegramHttp.pushUpdate(40, button(40, id, "A"));
    const applied: string[] = [];

    await poller.pollOnce(NOT_ABORTED, () => applied.push("applied"));

    expect(events.byId(id)?.answer?.option).toBe("A");
    expect(applied).toHaveLength(1);
    expect(offsets.get()).toBe(41);
    const restarted = new AbortController();
    const waiting = new TelegramPollerService(ctx).pollOnce(
      restarted.signal,
      () => undefined,
    );
    restarted.abort();
    await waiting;
    expect(telegramHttp.offsets).toEqual([null, 41]);
  });

  test("an update orch does not act on still moves the offset, so it is never read again", async () => {
    const { poller, offsets, telegramHttp } = setup();
    telegramHttp.pushUpdate(7, { update_id: 7, edited_message: { text: "x" } });
    telegramHttp.pushUpdate(8, button(8, "ev-nope1", "A"));

    await poller.pollOnce(NOT_ABORTED, () => undefined);

    expect(offsets.get()).toBe(9);
  });

  test("after an error the wait doubles up to five minutes, and the next good poll resets it", async () => {
    const { poller, telegramHttp } = setup();
    telegramHttp.failPolls(Array.from({ length: 12 }, () => NETWORK));

    const waits = await pollTimes(poller, 12);
    telegramHttp.pushUpdate(1, { update_id: 1 });
    const good = await poller.pollOnce(NOT_ABORTED, () => undefined);
    telegramHttp.failPolls([NETWORK]);
    const again = await poller.pollOnce(NOT_ABORTED, () => undefined);

    expect(waits).toEqual([
      2000, 4000, 8000, 16_000, 32_000, 64_000, 128_000, 256_000, 300_000, 300_000,
      300_000, 300_000,
    ]);
    expect(good).toBe(0);
    expect(again).toBe(2000);
  });

  test("a rate limit that asks for a longer wait is obeyed, up to the cap", async () => {
    const { poller, telegramHttp } = setup();
    telegramHttp.failPolls([
      { kind: "rate_limited", message: "slow down", retryAfterSeconds: 30 },
      { kind: "rate_limited", message: "slow down", retryAfterSeconds: 9000 },
    ]);

    const first = await poller.pollOnce(NOT_ABORTED, () => undefined);
    const second = await poller.pollOnce(NOT_ABORTED, () => undefined);

    expect([first, second]).toEqual([30_000, 300_000]);
  });

  test("each kind of error is logged once, and again only after polling worked in between", async () => {
    const { poller, telegramHttp, logger } = setup();
    telegramHttp.failPolls([NETWORK, NETWORK, REJECTED, NETWORK]);

    await poller.pollOnce(NOT_ABORTED, () => undefined);
    await poller.pollOnce(NOT_ABORTED, () => undefined);
    await poller.pollOnce(NOT_ABORTED, () => undefined);
    await poller.pollOnce(NOT_ABORTED, () => undefined);
    const quiet = warnings(logger.entries);
    telegramHttp.pushUpdate(1, { update_id: 1 });
    await poller.pollOnce(NOT_ABORTED, () => undefined);
    telegramHttp.failPolls([NETWORK]);
    await poller.pollOnce(NOT_ABORTED, () => undefined);

    expect(quiet).toHaveLength(2);
    expect(quiet[0]).toContain("(network)");
    expect(quiet[1]).toContain("(rejected)");
    expect(logger.entries.some((entry) => entry.message.includes("works again"))).toBe(
      true,
    );
    expect(warnings(logger.entries)).toHaveLength(3);
  });

  test("a call that returns nothing at once waits out the rest of a second", async () => {
    const telegramHttp = {
      ...makeTelegramHttpFake(),
      getUpdates: () => Promise.resolve({ ok: true as const, value: [] }),
    };
    const harness = makeEventsHarness(configFrom({ telegram: TELEGRAM }), {
      telegramHttp,
    });

    const wait = await new TelegramPollerService(harness.ctx).pollOnce(
      NOT_ABORTED,
      () => undefined,
    );

    expect(wait).toBe(1000);
  });

  test("the loop reads as updates come, calls back after an answer, and stop ends the waiting call", async () => {
    const { poller, raise, events, telegramHttp } = setup();
    const id = await raise();
    let nudged = 0;

    poller.start(() => {
      nudged += 1;
    });
    await Bun.sleep(0);
    const waitingBefore = telegramHttp.waiting();
    telegramHttp.pushUpdate(5, button(5, id, "B"));
    await Bun.sleep(0);
    await Bun.sleep(0);
    const answered = events.byId(id)?.answer?.option;
    await poller.stop();

    expect(waitingBefore).toBe(1);
    expect(answered).toBe("B");
    expect(nudged).toBe(1);
    expect(telegramHttp.waiting()).toBe(0);
    expect(telegramHttp.offsets.at(-1)).toBe(6);
  });

  test("it does not start when replies are off or no chat or token is set", async () => {
    const off = setup({ ...TELEGRAM, replies: false });
    const noChat = setup({ token_file: "/t/token" });
    const noToken = setup({ chat_id: CHAT });
    const withEnv = setup({ chat_id: CHAT, token_env: "ORCH_TG" });

    for (const unit of [off, noChat, noToken, withEnv])
      unit.poller.start(() => undefined);
    await Bun.sleep(0);

    expect([off, noChat, noToken].map((unit) => unit.telegramHttp.offsets)).toEqual([
      [],
      [],
      [],
    ]);
    expect(withEnv.telegramHttp.offsets).toEqual([null]);
    await withEnv.poller.stop();
  });
});
