import { expect, test } from "bun:test";

import { tryAbsPath } from "@/core/utils/paths.utils.ts";
import { makeClaudeFilesFake } from "@/testing/fakes/claudeFiles.fake.ts";
import { makeLoggerFake } from "@/testing/fakes/logger.fake.ts";
import { configFrom } from "@/testing/fixtures/journal.fixture.ts";
import { makeSignalsHarness } from "@/testing/fixtures/signals.fixture.ts";

import { StallScanService } from "./stallScan.service.ts";

const TRANSCRIPT = "/home/u/.claude/projects/p/s1.jsonl";

function hanging(atMs: number): string {
  return JSON.stringify({
    timestamp: new Date(atMs).toISOString(),
    message: {
      content: [
        { type: "tool_use", id: "tu9", name: "Bash", input: { command: "git push" } },
      ],
    },
  });
}

test("a working agent's call with no result for stall_min moves it to stalled, once", async () => {
  const harness = makeSignalsHarness(
    configFrom({ agents: { person_active_min: 0.0001 } }),
  );
  const claudeFiles = makeClaudeFilesFake();
  const path = tryAbsPath(TRANSCRIPT);
  if (path === null) throw new Error("not absolute");
  claudeFiles.setTranscripts(TRANSCRIPT, [
    { path, text: hanging(harness.clock.nowMs()), modifiedAtMs: harness.clock.nowMs() },
  ]);
  const ctx = { ...harness.ctx, gateways: { ...harness.ctx.gateways, claudeFiles } };
  await harness.hook("UserPromptSubmit", {
    session_id: "s1",
    transcript_path: TRANSCRIPT,
    prompt: "go",
  });
  const scan = new StallScanService(ctx);

  harness.clock.advanceMs(11 * 60_000);
  await scan.tick();
  const early = harness.agentState();
  harness.clock.advanceMs(60_000);
  await scan.tick();
  await harness.hook("PostToolUse", { tool_name: "Read" });
  harness.clock.advanceMs(60_000);
  const again = await scan.scan();

  expect(early).toBe("working");
  expect(harness.wakes()).toEqual([
    "stalled | agent lane: Bash has had no result for 12 min (a permission prompt?): git push",
  ]);
  expect(again).toEqual([]);
});

test("an agent with no transcript is skipped; an unreadable one is logged, never a stall", async () => {
  const harness = makeSignalsHarness();
  const logger = makeLoggerFake();
  const failing = {
    ...makeClaudeFilesFake(),
    sessionTranscripts: () =>
      Promise.resolve({ ok: false as const, error: { message: "EACCES" } }),
  };
  const ctx = {
    ...harness.ctx,
    gateways: { ...harness.ctx.gateways, logger, claudeFiles: failing },
  };

  const none = await new StallScanService(ctx).scan();
  await harness.hook("UserPromptSubmit", {
    session_id: "s1",
    transcript_path: TRANSCRIPT,
    prompt: "go",
  });
  const unreadable = await new StallScanService(ctx).scan();

  expect([none, unreadable]).toEqual([[], []]);
  expect(logger.entries.map((entry) => entry.message)).toEqual([
    `stalls: cannot read ${TRANSCRIPT}: EACCES`,
  ]);
});
