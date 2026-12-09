import { expect, test } from "bun:test";

import { makeFsFake } from "@/testing/fakes/fs.fake.ts";
import { makeJournalHarness } from "@/testing/fixtures/journal.fixture.ts";
import { TEST_PATHS } from "@/testing/fixtures/testGateways.fixture.ts";

import { ConfigGetUseCase } from "./configGet.useCase.ts";

async function setup(text: string | null) {
  const fs = makeFsFake();
  if (text !== null) await fs.writeFile(TEST_PATHS.config, text);
  return new ConfigGetUseCase(makeJournalHarness(undefined, { fs }).ctx);
}

test("reads a key, a section or everything, with defaults filled in", async () => {
  const useCase = await setup("[wakes]\ncoalesce_s = 3\n");

  expect(await useCase.execute({ path: "wakes.coalesce_s" })).toEqual({
    ok: true,
    value: { path: "wakes.coalesce_s", value: 3 },
  });
  expect(await useCase.execute({ path: "telegram.chat_id" })).toEqual({
    ok: true,
    value: { path: "telegram.chat_id", value: null },
  });
  const all = await useCase.execute({});
  expect(all.ok ? Object.keys(all.value.value ?? {}) : []).toContain("timers");
  const section = await useCase.execute({ path: "timers" });
  expect(section.ok ? section.value.value : null).toEqual({ tick_s: 5 });
});

test("an unknown section and an invalid file are errors", async () => {
  const unknown = await (await setup(null)).execute({ path: "nope.x" });
  const broken = await (await setup("[wakes]\ncoalesce_s = -1\n")).execute({});

  expect(unknown.ok ? "" : unknown.error.code).toBe("not_found");
  expect(broken.ok ? "" : broken.error.code).toBe("internal");
});
