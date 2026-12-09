import { expect, test } from "bun:test";

import type { Lock } from "@/modules/journal/entities/resourceLock.entity.ts";
import { makeJournalHarness } from "@/testing/fixtures/journal.fixture.ts";

import { ResourceLockRepository } from "./resourceLock.repository.ts";

const HELD: Lock = {
  orchestratorId: "o1",
  name: "prod",
  holder: {
    agentId: "a1",
    agentName: "lane",
    reason: "deploy",
    since: 100,
    expiresAt: 900,
    ttlMs: 800,
  },
  queue: [{ agentId: "a2", agentName: "api", reason: "migrate", since: 110, ttlMs: 300 }],
  version: 2,
  updatedAt: 110,
};

test("a lock saved is read back whole, and saving again replaces its holder and queue", () => {
  const { ctx } = makeJournalHarness();
  const locks = new ResourceLockRepository(ctx);

  locks.save(HELD);
  expect(locks.byName("o1", "prod")).toEqual(HELD);
  locks.save({ ...HELD, holder: null, queue: [], version: 3 });

  expect(locks.byName("o1", "prod")).toMatchObject({
    holder: null,
    queue: [],
    version: 3,
  });
  expect(locks.byName("o1", "stage")).toBeNull();
});

test("busy locks are those someone holds or waits for; a free one stays out of the list", () => {
  const { ctx } = makeJournalHarness();
  const locks = new ResourceLockRepository(ctx);
  locks.save(HELD);
  locks.save({ ...HELD, name: "free", holder: null, queue: [] });
  locks.save({ ...HELD, orchestratorId: "o2", name: "stage" });

  expect(locks.busy(null).map((lock) => `${lock.orchestratorId}/${lock.name}`)).toEqual([
    "o1/prod",
    "o2/stage",
  ]);
  expect(locks.busy("o2").map((lock) => lock.name)).toEqual(["stage"]);
});

test("the locks an agent holds or waits for are found by its id", () => {
  const { ctx } = makeJournalHarness();
  const locks = new ResourceLockRepository(ctx);
  locks.save(HELD);
  locks.save({
    ...HELD,
    name: "stage",
    holder: null,
    queue: HELD.queue,
  });

  expect(locks.involving("a1").map((lock) => lock.name)).toEqual(["prod"]);
  expect(locks.involving("a2").map((lock) => lock.name)).toEqual(["prod", "stage"]);
  expect(locks.involving("a9")).toEqual([]);
});

test("an unreadable holder or queue column reads as free and empty", () => {
  const { ctx, database } = makeJournalHarness();
  const locks = new ResourceLockRepository(ctx);
  locks.save(HELD);
  database.exec("PRAGMA ignore_check_constraints = ON");
  database.run("UPDATE locks SET holder = '{\"agentId\": 1}', queue = '[1]'", []);

  expect(locks.byName("o1", "prod")).toMatchObject({ holder: null, queue: [] });
});
