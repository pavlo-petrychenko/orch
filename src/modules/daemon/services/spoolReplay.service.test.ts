import { expect, test } from "bun:test";

import { joinAbs } from "@/core/utils/paths.utils.ts";
import { createRegistry } from "@/core/utils/registry.utils.ts";
import { StopHook } from "@/modules/signals/index.ts";
import { makeFsFake } from "@/testing/fakes/fs.fake.ts";
import { makeLoggerFake } from "@/testing/fakes/logger.fake.ts";
import { makeSqliteMemory } from "@/testing/fakes/sqlite.fake.ts";
import { makeAppContext } from "@/testing/fixtures/appContext.fixture.ts";
import { migrate } from "@/testing/fixtures/journal.fixture.ts";
import { TEST_PATHS } from "@/testing/fixtures/testGateways.fixture.ts";

import { SpoolReplayService } from "./spoolReplay.service.ts";

function envelope(event: string, at: number) {
  return JSON.stringify({ event, terminalId: "t1", receivedAtMs: at, payload: {} });
}

test("spooled events are replayed oldest first, then deleted; a broken file is dropped", async () => {
  const fs = makeFsFake();
  const logger = makeLoggerFake();
  const database = migrate(makeSqliteMemory());
  const ctx = makeAppContext(
    { fs, logger, openDatabase: () => database },
    createRegistry([], [StopHook]),
  );
  const seen: string[] = [];
  const original = ctx.registry.invokeHook.bind(ctx.registry);
  const registry = {
    ...ctx.registry,
    invokeHook: (...args: Parameters<typeof original>) => {
      seen.push(JSON.stringify(args[1].payload));
      return original(...args);
    },
  };
  await fs.mkdir(TEST_PATHS.spool);
  await fs.writeFile(joinAbs(TEST_PATHS.spool, "200-1.json"), envelope("Stop", 200));
  await fs.writeFile(
    joinAbs(TEST_PATHS.spool, "100-1.json"),
    envelope("SessionEnd", 100),
  );
  await fs.writeFile(joinAbs(TEST_PATHS.spool, "150-1.json"), "{broken");
  await fs.writeFile(joinAbs(TEST_PATHS.spool, "300-1.json.tmp"), envelope("Stop", 300));

  const count = await new SpoolReplayService({ ...ctx, registry }).replay();

  expect(count).toBe(2);
  expect(seen.map((payload) => JSON.parse(payload).receivedAtMs)).toEqual([100, 200]);
  expect(seen.every((payload) => JSON.parse(payload).replayed === true)).toBe(true);
  expect(
    [...fs.files.keys()].filter((path) => path.startsWith(TEST_PATHS.spool)),
  ).toEqual([joinAbs(TEST_PATHS.spool, "300-1.json.tmp")]);
  expect(
    logger.entries.some((entry) => entry.message.includes("150-1.json is unreadable")),
  ).toBe(true);
});

test("no spool folder means nothing to replay", async () => {
  const ctx = makeAppContext({}, createRegistry([], []));
  expect(await new SpoolReplayService(ctx).replay()).toBe(0);
});
