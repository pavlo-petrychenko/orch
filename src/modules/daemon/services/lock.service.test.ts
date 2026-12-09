import { describe, expect, test } from "bun:test";

import { makeFsFake } from "@/testing/fakes/fs.fake.ts";
import { FAKE_PID, makeProcFake } from "@/testing/fakes/process.fake.ts";
import { makeAppContext } from "@/testing/fixtures/appContext.fixture.ts";
import { TEST_PATHS } from "@/testing/fixtures/testGateways.fixture.ts";

import { LockService } from "./lock.service.ts";

const LOCK = TEST_PATHS.lock;
const OTHER_PID = 777;

function setup() {
  const fs = makeFsFake();
  const proc = makeProcFake();
  const service = new LockService(makeAppContext({ fs, proc }));
  return { fs, proc, service };
}

describe("LockService", () => {
  test("takes a free lock and writes this pid", async () => {
    const { fs, service } = setup();
    expect(await service.acquire(LOCK)).toEqual({ ok: true, value: undefined });
    expect(fs.files.get(LOCK)).toBe(`${FAKE_PID}\n`);
  });

  test("refuses a lock held by a live process and names it", async () => {
    const { fs, proc, service } = setup();
    await fs.writeFile(LOCK, `${OTHER_PID}\n`);
    proc.alivePids.add(OTHER_PID);

    const result = await service.acquire(LOCK);

    expect(result.ok).toBe(false);
    expect(result.ok ? "" : result.error.message).toContain(`pid ${OTHER_PID}`);
    expect(result.ok ? "" : result.error.code).toBe("conflict");
    expect(fs.files.get(LOCK)).toBe(`${OTHER_PID}\n`);
  });

  test("takes over a lock whose holder is gone", async () => {
    const { fs, service } = setup();
    await fs.writeFile(LOCK, `${OTHER_PID}\n`);

    expect((await service.acquire(LOCK)).ok).toBe(true);
    expect(fs.files.get(LOCK)).toBe(`${FAKE_PID}\n`);
  });

  test("takes over a lock file with garbage in it", async () => {
    const { fs, service } = setup();
    await fs.writeFile(LOCK, "not a pid");

    expect((await service.acquire(LOCK)).ok).toBe(true);
  });

  test("release removes the lock only when this process holds it", async () => {
    const { fs, service } = setup();
    await service.acquire(LOCK);
    await service.release(LOCK);
    expect(fs.files.has(LOCK)).toBe(false);

    await fs.writeFile(LOCK, `${OTHER_PID}\n`);
    await service.release(LOCK);
    expect(fs.files.has(LOCK)).toBe(true);
  });
});
