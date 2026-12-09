import { afterEach, describe, expect, test } from "bun:test";
import { existsSync, readFileSync, statSync } from "node:fs";

import { joinAbs } from "@/core/utils/paths.utils.ts";
import { makeClockFake } from "@/testing/fakes/clock.fake.ts";
import { createTempDir, type TempDir } from "@/testing/utils/tempDir.utils.ts";

import { appendWithRotation, LoggerAdapter } from "./logger.adapter.ts";
import { MAX_LOG_BYTES } from "./logger.constants.ts";

let tempDir: TempDir | null = null;

afterEach(() => {
  tempDir?.remove();
  tempDir = null;
});

function logPath() {
  tempDir = createTempDir("orch-log");
  return joinAbs(tempDir.path, "orch.log");
}

describe("LoggerAdapter level filtering", () => {
  test("a message below the minimum level is not written at all", () => {
    const path = logPath();
    const logger = new LoggerAdapter(path, "warn", makeClockFake());

    logger.debug("hidden");
    logger.info("hidden too");

    expect(existsSync(path)).toBe(false);
  });

  test("lines carry the clock's time, the level and the message", () => {
    const path = logPath();
    const logger = new LoggerAdapter(path, "debug", makeClockFake(0));

    logger.debug("d");
    logger.info("i");
    logger.warn("w");
    logger.error("e");

    const lines = readFileSync(path, "utf-8").trim().split("\n");
    expect(lines).toHaveLength(4);
    expect(lines[0]).toStartWith("1970-01-01T00:00:00.000Z [debug] pid=");
    expect(lines[3]).toEndWith("[error] pid=" + process.pid + " e");
  });

  test("an unwritable log never throws into the caller", () => {
    const blocker = logPath();
    appendWithRotation(blocker, "this is a file, not a folder");
    const logger = new LoggerAdapter(
      joinAbs(blocker, "orch.log"),
      "info",
      makeClockFake(),
    );

    expect(() => logger.error("nowhere to go")).not.toThrow();
  });
});

describe("appendWithRotation", () => {
  test("a write over the cap rotates the live file to .1 first", () => {
    const path = logPath();
    const filler = "x".repeat(MAX_LOG_BYTES - 10);
    appendWithRotation(path, filler);
    expect(existsSync(`${path}.1`)).toBe(false);

    appendWithRotation(path, "y".repeat(100));

    expect(readFileSync(`${path}.1`, "utf-8")).toContain(filler);
    expect(readFileSync(path, "utf-8").trim()).toBe("y".repeat(100));
  });

  test("a second rotation moves .1 to .2 and drops anything older", () => {
    const path = logPath();
    appendWithRotation(path, "x".repeat(MAX_LOG_BYTES - 10));
    appendWithRotation(path, "generation-1".repeat(100));
    appendWithRotation(path, "x".repeat(MAX_LOG_BYTES - 10));
    appendWithRotation(path, "generation-2".repeat(100));

    expect(readFileSync(`${path}.2`, "utf-8")).toContain("generation-1");
    expect(readFileSync(path, "utf-8").trim()).toBe("generation-2".repeat(100));
    expect(existsSync(`${path}.3`)).toBe(false);
  });

  test("the live file stays under the cap", () => {
    const path = logPath();
    appendWithRotation(path, "x".repeat(MAX_LOG_BYTES - 10));
    appendWithRotation(path, "y".repeat(50));

    expect(statSync(path).size).toBeLessThan(MAX_LOG_BYTES);
  });
});
