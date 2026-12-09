import { expect, test } from "bun:test";

import { tryAbsPath } from "@/core/utils/paths.utils.ts";
import { makeLifecycleHarness } from "@/testing/fixtures/lifecycle.fixture.ts";

import { SessionLauncherService } from "./sessionLauncher.service.ts";

const SPEC = {
  spaceName: "lane",
  launch: { command: ["claude"], flags: ["--x"], cwd: "/ws/app", env: {} },
  session: { kind: "new" as const, sessionId: "s-1" },
  task: "go",
  labels: { "orch.agent": "ag-1" },
  trustRoots: ["/ws"],
};

test("a session starts in a background space, labelled, with its argv", async () => {
  const h = makeLifecycleHarness();
  const started = await new SessionLauncherService(h.ctx).start(SPEC);

  expect(started).toEqual({
    ok: true,
    value: {
      terminalId: "terminal-1",
      spaceId: "space-1",
      argv: ["claude", "--session-id", "s-1", "--x", "--"],
    },
  });
  expect(h.herdrApp.spaces[0]).toMatchObject({ focus: "background", task: "go" });
  expect(h.herdrCore.labelled).toEqual([
    { terminalId: "terminal-1", labels: { "orch.agent": "ag-1" } },
  ]);
});

test("a relative folder or a Herdr failure is an error", async () => {
  const h = makeLifecycleHarness();
  const launcher = new SessionLauncherService(h.ctx);
  h.herdrApp.failNext("down");

  const relative = await launcher.start({
    ...SPEC,
    launch: { ...SPEC.launch, cwd: "ws" },
  });
  const failed = await launcher.start(SPEC);

  expect(relative.ok ? "" : relative.error).toContain("not absolute");
  expect(failed.ok ? "" : failed.error).toBe("Herdr did not open a space: down");
});

test("a session resumes only when its transcript exists", async () => {
  const h = makeLifecycleHarness();
  const launcher = new SessionLauncherService(h.ctx);
  const transcript = tryAbsPath("/ws/app/t.jsonl");
  if (transcript === null) throw new Error("not absolute");
  h.claudeFiles.setTranscriptPath("/ws/app", "s-1", transcript);

  expect(await launcher.modeFor("/ws/app", "s-1")).toEqual({
    kind: "resume",
    sessionId: "s-1",
  });
  expect(await launcher.modeFor("/ws/app", "s-2")).toEqual({
    kind: "new",
    sessionId: "s-2",
  });
  expect(await launcher.modeFor("ws", "s-1")).toEqual({ kind: "new", sessionId: "s-1" });
});
