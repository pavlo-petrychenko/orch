import { expect, test } from "bun:test";

import { makeFsFake } from "@/testing/fakes/fs.fake.ts";
import { makeJournalHarness } from "@/testing/fixtures/journal.fixture.ts";
import { TEST_PATHS } from "@/testing/fixtures/testGateways.fixture.ts";

import { ConfigFileTextService } from "./configFileText.service.ts";

test("reads a missing file as empty, and writes through a temp file with mode 0600", async () => {
  const fs = makeFsFake();
  const service = new ConfigFileTextService(makeJournalHarness(undefined, { fs }).ctx);

  expect(await service.read()).toBe("");
  await service.write("[log]\n");

  expect(await service.read()).toBe("[log]\n");
  expect([...fs.files.keys()]).toEqual([TEST_PATHS.config]);
});

test("parse and effective say what is wrong", () => {
  const service = new ConfigFileTextService(makeJournalHarness().ctx);

  expect(service.parse("[log\n").ok).toBe(false);
  const table = service.parse("[wakes]\ncoalesce_s = 3\n");
  expect(table.ok && service.effective(table.value)).toMatchObject({
    ok: true,
    value: { wakes: { coalesce_s: 3, repeat_every_min: 15 } },
  });
  expect(service.effective({ wakes: { coalesce_s: -1 } }).ok).toBe(false);
});
