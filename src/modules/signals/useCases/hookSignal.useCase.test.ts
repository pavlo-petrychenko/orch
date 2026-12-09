import { expect, test } from "bun:test";

import { HookEnvelopeSchema } from "@/core/schemas/hookEnvelope.schema.ts";
import type { JsonRecord } from "@/core/types/json.typedefs.ts";
import { makeLoggerFake } from "@/testing/fakes/logger.fake.ts";
import { configFrom } from "@/testing/fixtures/journal.fixture.ts";
import {
  makeSignalsHarness,
  recordedSession,
} from "@/testing/fixtures/signals.fixture.ts";
import { inSequence } from "@/testing/utils/sequence.utils.ts";

import { HookSignalUseCase } from "./hookSignal.useCase.ts";

function envelope(terminalId: string | null, payload: JsonRecord = {}) {
  return HookEnvelopeSchema.parse({
    event: "Stop",
    terminalId,
    receivedAtMs: 1,
    payload,
  });
}

test("a terminal orch does not own gets no decision and leaves the journal untouched", async () => {
  const harness = makeSignalsHarness();
  const events = () =>
    harness.ctx.gateways
      .openDatabase(harness.ctx.paths.db)
      .query("SELECT seq FROM events", []).length;
  const before = events();
  const useCase = new HookSignalUseCase(harness.ctx);

  expect(await useCase.execute(envelope("t-stranger"))).toEqual({
    ok: true,
    value: { claude: null },
  });
  expect(await useCase.execute(envelope(null))).toEqual({
    ok: true,
    value: { claude: null },
  });
  expect(events()).toBe(before);
});

test("a payload orch cannot read fails open: no decision, one error logged", async () => {
  const harness = makeSignalsHarness();
  const logger = makeLoggerFake();
  const ctx = { ...harness.ctx, gateways: { ...harness.ctx.gateways, logger } };

  const result = await new HookSignalUseCase(ctx).execute(
    HookEnvelopeSchema.parse({
      event: "PreToolUse",
      terminalId: "t-agent",
      receivedAtMs: 1,
      payload: { tool_name: 42 },
    }),
  );

  expect(result).toEqual({ ok: true, value: { claude: null } });
  expect(logger.entries.map((entry) => entry.level)).toEqual(["error"]);
  expect(logger.entries[0]?.message).toContain("failed open");
});

/** A whole recorded session (the M0 spike: permission prompts, a denied and a
 * rejected write, two MCP calls moved to the background, task notifications, a
 * compaction, subagent stops) replayed as an adopted agent's hooks. The agent never
 * declares, so each Stop is blocked once and Claude stops again, as it does. The person
 * window is cut to a few ms so every prompt (typed by the spike driver) counts once. */
test("noise.replay: a long recorded session raises exactly these wakes, none for background or subagents", async () => {
  const harness = makeSignalsHarness(
    configFrom({ agents: { person_active_min: 0.0001 } }),
  );
  const start = harness.clock.nowMs();
  const blocked = await inSequence(recordedSession("spikeSession"), async (recorded) => {
    harness.clock.setNowMs(start + recorded.atMs);
    // A permission prompt's hook stays open while the terminal's dialog is answered,
    // and the next recorded hook is that answer.
    if (recorded.event === "PermissionRequest") {
      await harness.startHook(recorded.event, recorded.payload);
      return null;
    }
    const claude = await harness.hook(recorded.event, recorded.payload);
    if (claude === null) return null;
    // Blocked: Claude goes on, and its next Stop says a Stop hook already continued it.
    harness.clock.advanceMs(500);
    const again = await harness.hook("Stop", {
      ...recorded.payload,
      stop_hook_active: true,
    });
    return `${recorded.atMs} ${recorded.event} blocked, then ${again === null ? "allowed" : "blocked"}`;
  });
  const answers = blocked.filter((answer) => answer !== null);

  expect(answers).toEqual([
    "40401 Stop blocked, then allowed",
    "93744 Stop blocked, then allowed",
    "198175 Stop blocked, then allowed",
    "240892 Stop blocked, then allowed",
    "331376 Stop blocked, then allowed",
    "556497 Stop blocked, then allowed",
    "779251 Stop blocked, then allowed",
  ]);
  const out = "/tmp/orch-spike/spikes/proj";
  expect(harness.wakes()).toEqual([
    `waiting_permission | agent lane: permission prompt for Bash: echo one > ${out}/out1.txt`,
    "turn_ended | agent lane: turn ended with no declaration",
    `waiting_permission | agent lane: permission prompt for Bash: echo two > ${out}/out2.txt`,
    "turn_ended | agent lane: turn ended with no declaration",
    `waiting_permission | agent lane: permission prompt for Bash: echo three > ${out}/out3.txt`,
    "turn_ended | agent lane: turn ended with no declaration",
    `waiting_permission | agent lane: permission prompt for Bash: echo four > ${out}/out4.txt`,
    `waiting_permission | agent lane: permission prompt for Bash: echo five > ${out}/out5.txt`,
    "turn_ended | agent lane: turn ended with no declaration",
    "turn_ended | agent lane: turn ended with no declaration",
    "turn_ended | agent lane: turn ended with no declaration",
    "turn_ended | agent lane: turn ended with no declaration",
    "lost | agent lane: lost: its session ended (other)",
  ]);
  expect(harness.agentState()).toBe("lost");
});
