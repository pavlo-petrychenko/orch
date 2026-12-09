import { describe, expect, test } from "bun:test";

import { TimerLoopService } from "@/modules/timers/index.ts";
import { makeConfigFileOverFs } from "@/testing/fakes/configFile.fake.ts";
import { makeFsFake } from "@/testing/fakes/fs.fake.ts";
import { makeJournalHarness } from "@/testing/fixtures/journal.fixture.ts";
import { TEST_PATHS } from "@/testing/fixtures/testGateways.fixture.ts";

import { ConfigSetUseCase } from "./configSet.useCase.ts";

const FILE = "# my settings\n[telegram]\nchat_id = 123456789 # me\n";

async function setup(text = FILE) {
  const fs = makeFsFake();
  await fs.writeFile(TEST_PATHS.config, text);
  const harness = makeJournalHarness(undefined, {
    fs,
    configFile: makeConfigFileOverFs(TEST_PATHS.config, fs),
  });
  return { ...harness, fs, useCase: new ConfigSetUseCase(harness.ctx) };
}

describe("config_set", () => {
  test("rejects an invalid value and writes nothing", async () => {
    const { useCase, fs } = await setup();

    const results = await Promise.all([
      useCase.execute({ path: "timers.tick_s", value: -1 }),
      useCase.execute({ path: "timers.tick_s", value: "fast" }),
      useCase.execute({ path: "timers.nope", value: 1 }),
      useCase.execute({ path: "wakes.resend_after_min", value: [4, 2] }),
      useCase.execute({ path: "timers", value: 1 }),
    ]);

    expect(results.map((result) => (result.ok ? "ok" : result.error.code))).toEqual([
      "invalid_input",
      "invalid_input",
      "invalid_input",
      "invalid_input",
      "invalid_input",
    ]);
    expect(fs.files.get(TEST_PATHS.config)).toBe(FILE);
  });

  test("person.name sets what texts call the person; a blank one is refused", async () => {
    const { useCase, fs, ctx } = await setup();

    const blank = await useCase.execute({ path: "person.name", value: " " });
    const named = await useCase.execute({ path: "person.name", value: "Anna" });

    expect(blank.ok ? "ok" : blank.error.code).toBe("invalid_input");
    expect(named).toEqual({
      ok: true,
      value: { path: "person.name", value: "Anna", previous: "the user" },
    });
    expect(fs.files.get(TEST_PATHS.config)).toBe(`${FILE}\n[person]\nname = "Anna"\n`);
    expect(ctx.config.person).toEqual({ name: "Anna", nameAtStart: "Anna" });
  });

  test("accepts a valid value, keeps the comments, and the daemon uses it at once", async () => {
    const { useCase, fs, ctx } = await setup();
    const loop = new TimerLoopService(ctx);
    expect(loop.delayMs([], 0)).toBe(5000);

    const result = await useCase.execute({ path: "timers.tick_s", value: 2 });

    expect(result).toEqual({
      ok: true,
      value: { path: "timers.tick_s", value: 2, previous: 5 },
    });
    expect(fs.files.get(TEST_PATHS.config)).toBe(`${FILE}\n[timers]\ntick_s = 2\n`);
    expect(ctx.config.timers.tickS).toBe(2);
    expect(loop.delayMs([], 0)).toBe(2000);
  });

  test("null removes the key and brings back the default", async () => {
    const { useCase, ctx } = await setup("[timers]\ntick_s = 2\n");

    const result = await useCase.execute({ path: "timers.tick_s", value: null });

    expect(result).toEqual({
      ok: true,
      value: { path: "timers.tick_s", value: 5, previous: 2 },
    });
    expect(ctx.config.timers.tickS).toBe(5);
  });

  test("a file it cannot parse, or edit in place, is refused", async () => {
    const broken = await (
      await setup("[timers\n")
    ).useCase.execute({ path: "timers.tick_s", value: 2 });
    const multiline = await (
      await setup("[outbox]\nbackoff_s = [\n  5,\n  30,\n]\n")
    ).useCase.execute({ path: "outbox.backoff_s", value: [1] });

    expect(broken.ok ? "" : broken.error.code).toBe("internal");
    expect(multiline.ok ? "" : multiline.error.code).toBe("conflict");
  });
});
