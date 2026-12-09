import { expect, test } from "bun:test";

import { MIGRATIONS } from "@/modules/daemon/constants/migrations.constants.ts";
import { MigrateService } from "@/modules/daemon/services/migrate.service.ts";
import { makeSqliteMemory } from "@/testing/fakes/sqlite.fake.ts";
import { makeAppContext } from "@/testing/fixtures/appContext.fixture.ts";

import { DaemonMetaRepository } from "./daemonMeta.repository.ts";

function migratedDatabase() {
  const database = makeSqliteMemory();
  new MigrateService(makeAppContext()).migrate(database, MIGRATIONS);
  return database;
}

test("a key reads back what was set, and a missing key is null", () => {
  const database = migratedDatabase();
  const repository = new DaemonMetaRepository(makeAppContext());

  expect(repository.get(database, "k")).toBeNull();
  repository.set(database, "k", "v1");
  expect(repository.get(database, "k")).toBe("v1");
});

test("setting a key again replaces its value", () => {
  const database = migratedDatabase();
  const repository = new DaemonMetaRepository(makeAppContext());

  repository.set(database, "k", "v1");
  repository.set(database, "k", "v2");

  expect(repository.get(database, "k")).toBe("v2");
});
