import { describe, expect, test } from "bun:test";

import { AppendService } from "@/modules/journal/index.ts";
import { makeJournalHarness } from "@/testing/fixtures/journal.fixture.ts";

import { AtRestService } from "./atRest.service.ts";

const BACKGROUND = "1 MCP task still running";

function rig() {
  const harness = makeJournalHarness();
  const appender = new AppendService(harness.ctx);
  const atRest = new AtRestService(harness.ctx);
  const stop = () => appender.append({ type: "TerminalAtRest", terminalId: "t1" }, "t");
  const prompt = () => appender.append({ type: "TerminalBusy", terminalId: "t1" }, "t");
  return { ...harness, atRest, stop, prompt };
}

describe("AtRestService", () => {
  test("a Stop and a Herdr idle or done is at rest", async () => {
    const { atRest, stop, herdrCore } = rig();
    stop();

    herdrCore.setStatus("t1", "done");
    const done = await atRest.check("t1");
    herdrCore.setStatus("t1", "idle");
    const idle = await atRest.check("t1");

    expect([done, idle]).toEqual([
      { kind: "at_rest", terminalId: "t1" },
      { kind: "at_rest", terminalId: "t1" },
    ]);
  });

  test.each([
    BACKGROUND,
    "2 background tasks still running",
    "1 shell task still running",
    "3 tasks still running",
  ])("working with only background tasks (%s), after a Stop, is at rest", async (msg) => {
    const { atRest, stop, herdrCore } = rig();
    stop();
    herdrCore.setTerminal("t1", { status: "working", statusMsg: msg });

    expect(await atRest.check("t1")).toEqual({ kind: "at_rest", terminalId: "t1" });
  });

  test("working after a UserPromptSubmit is busy, whatever Herdr says", async () => {
    const { atRest, stop, prompt, herdrCore } = rig();
    stop();
    prompt();
    herdrCore.setTerminal("t1", { status: "working", statusMsg: BACKGROUND });

    const verdict = await atRest.check("t1");

    expect(verdict.kind).toBe("busy");
  });

  test("a real working turn is busy even after a Stop: no message, or another message", async () => {
    const { atRest, stop, herdrCore } = rig();
    stop();

    herdrCore.setTerminal("t1", { status: "working", statusMsg: null });
    const silent = await atRest.check("t1");
    herdrCore.setTerminal("t1", {
      status: "working",
      statusMsg: "1 subagent still running",
    });
    const subagent = await atRest.check("t1");

    expect(silent).toMatchObject({
      kind: "busy",
      reason: expect.stringContaining("working"),
    });
    expect(subagent).toMatchObject({
      kind: "busy",
      reason: expect.stringContaining("1 subagent still running"),
    });
  });

  test("no terminal, a gone terminal and a dead one are busy with a reason; an unreachable core is not", async () => {
    const { atRest, stop, herdrCore } = rig();
    stop();

    const none = await atRest.check(null);
    const gone = await atRest.check("t1");
    herdrCore.setTerminal("t1", { live: false });
    const dead = await atRest.check("t1");

    expect([none.kind, gone.kind, dead.kind]).toEqual(["busy", "busy", "busy"]);
    expect(gone).toMatchObject({ reason: "terminal t1 is gone" });
  });
});
