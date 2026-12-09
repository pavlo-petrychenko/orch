import { type Config, ConfigSchema } from "@/core/schemas/config.schema.ts";
import type { AppContext, CallerIdentity } from "@/core/types/context.typedefs.ts";
import type { JsonRecord } from "@/core/types/json.typedefs.ts";
import { createRegistry } from "@/core/utils/registry.utils.ts";
import type { Gateways } from "@/gateways/gateways.typedefs.ts";
import type { Sqlite } from "@/gateways/sqlite/sqlite.typedefs.ts";
import { MIGRATIONS } from "@/modules/daemon/constants/migrations.constants.ts";
import { type ClockFake, makeClockFake } from "@/testing/fakes/clock.fake.ts";
import { type HerdrCoreFake, makeHerdrCoreFake } from "@/testing/fakes/herdrCore.fake.ts";
import { type LoggerFake, makeLoggerFake } from "@/testing/fakes/logger.fake.ts";
import { makeSqliteMemory } from "@/testing/fakes/sqlite.fake.ts";
import {
  makeTelegramHttpFake,
  type TelegramHttpFake,
} from "@/testing/fakes/telegramHttp.fake.ts";
import { makeAppContext, TEST_CALLER } from "@/testing/fixtures/appContext.fixture.ts";

export const T0 = 1_700_000_000_000;

/** A config built from the file's snake_case form, defaults filled in. */
export function configFrom(file: JsonRecord): Config {
  return ConfigSchema.parse(file);
}

export function migrate(database: Sqlite): Sqlite {
  for (const migration of MIGRATIONS) database.exec(migration.sql);
  database.setUserVersion(MIGRATIONS.length);
  return database;
}

export type JournalHarness = {
  readonly ctx: AppContext;
  readonly database: Sqlite;
  readonly clock: ClockFake;
  readonly logger: LoggerFake;
  readonly herdrCore: HerdrCoreFake;
  readonly telegramHttp: TelegramHttpFake;
};

/** A context whose database has every migration applied, with the fakes a journal
 * test looks at handed back by name. */
export function makeJournalHarness(
  config: Config = configFrom({}),
  overrides: Partial<Gateways> = {},
  caller: CallerIdentity = TEST_CALLER,
): JournalHarness {
  const database = migrate(makeSqliteMemory());
  const clock = makeClockFake(T0);
  const logger = makeLoggerFake();
  const herdrCore = makeHerdrCoreFake();
  const telegramHttp = makeTelegramHttpFake();
  const ctx = makeAppContext(
    {
      clock,
      logger,
      herdrCore,
      telegramHttp,
      openDatabase: () => database,
      ...overrides,
    },
    createRegistry([], []),
    config,
    caller,
  );
  return { ctx, database, clock, logger, herdrCore, telegramHttp };
}
