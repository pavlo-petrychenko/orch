import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";
import { SessionStartHook } from "@/modules/signals/index.ts";
import { makeLoggerFake } from "@/testing/fakes/logger.fake.ts";
import { makeSqliteMemory } from "@/testing/fakes/sqlite.fake.ts";
import { makeAppContext } from "@/testing/fixtures/appContext.fixture.ts";
import { migrate } from "@/testing/fixtures/journal.fixture.ts";

import { HookIngestUseCase } from "./hookIngest.useCase.ts";

const ENVELOPE = {
  terminalId: "t1",
  receivedAtMs: 1,
  payload: { session_id: "s1" },
  replayed: false,
} as const;

function ingest() {
  const logger = makeLoggerFake();
  const database = migrate(makeSqliteMemory());
  const ctx = makeAppContext(
    { logger, openDatabase: () => database },
    createRegistry([], [SessionStartHook]),
  );
  return { logger, useCase: new HookIngestUseCase(ctx) };
}

test("an event with a registered hook is handled; an unowned terminal gets no decision", async () => {
  const { useCase } = ingest();

  const result = await useCase.execute({ ...ENVELOPE, event: "SessionStart" });

  expect(result).toEqual({
    ok: true,
    value: { accepted: true, handled: true, result: { claude: null } },
  });
});

test("an event nobody handles is accepted and dropped", async () => {
  const { useCase } = ingest();

  const result = await useCase.execute({ ...ENVELOPE, event: "Stop" });

  expect(result).toEqual({
    ok: true,
    value: { accepted: true, handled: false, result: null },
  });
});
