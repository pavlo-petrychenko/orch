import { expect, test } from "bun:test";

import { tryAbsPath } from "@/core/utils/paths.utils.ts";
import { makeProcFake } from "@/testing/fakes/process.fake.ts";

import { HerdrAppAdapter } from "./herdrApp.adapter.ts";

const FOLDER = tryAbsPath("/work/repo");
if (FOLDER === null) throw new Error("not absolute");

test("space.new passes one JSON object and returns the space and terminal ids", async () => {
  const proc = makeProcFake();
  proc.enqueue({
    stdout: '{ "space": "sp1", "tab": "tb1", "terminal": "t3" }\n',
    stderr: "",
    exitCode: 0,
  });
  const app = new HerdrAppAdapter(proc, "herdr-app");

  const handle = await app.spaceNew({
    name: "lane",
    folder: FOLDER,
    argv: ["claude", "--session-id", "u1"],
    task: "Your brief: /b.md. Read it, then start.",
    focus: "background",
  });

  expect(handle).toEqual({ ok: true, value: { spaceId: "sp1", terminalId: "t3" } });
  expect(proc.calls[0]?.command).toBe("herdr-app");
  expect(proc.calls[0]?.args.slice(0, 2)).toEqual(["do", "space.new"]);
  expect(JSON.parse(proc.calls[0]?.args[2] ?? "")).toEqual({
    name: "lane",
    folder: "/work/repo",
    argv: ["claude", "--session-id", "u1"],
    focus: false,
    task: "Your brief: /b.md. Read it, then start.",
  });
});

test("a refused command, a failed exit and a bad reply are errors", async () => {
  const proc = makeProcFake();
  const app = new HerdrAppAdapter(proc, "herdr-app");
  proc.enqueue({ stdout: '{"error": "no window"}', stderr: "", exitCode: 1 });
  proc.enqueue({ stdout: "", stderr: "boom", exitCode: 2 });
  proc.enqueue({ stdout: '{"space": "sp1"}', stderr: "", exitCode: 0 });
  const spec = {
    name: "x",
    folder: FOLDER,
    argv: ["claude"],
    task: null,
    focus: "focus",
  } as const;

  expect(await app.spaceNew(spec)).toEqual({
    ok: false,
    error: { message: "space.new: no window" },
  });
  expect(await app.spaceClose("sp1")).toEqual({
    ok: false,
    error: { message: "space.close exited 2: boom" },
  });
  expect((await app.spaceNew(spec)).ok).toBe(false);
  expect(JSON.parse(proc.calls[1]?.args[2] ?? "")).toEqual({
    id: "sp1",
    confirmed: true,
  });
});

test("layout.switch names the layout, and a thrown timeout is an error", async () => {
  const proc = makeProcFake();
  const app = new HerdrAppAdapter(proc, "herdr-app");
  expect(await app.layoutSwitch("orch")).toEqual({ ok: true, value: undefined });
  expect(JSON.parse(proc.calls[0]?.args[2] ?? "")).toEqual({ name: "orch" });

  const slow = new HerdrAppAdapter(
    { ...proc, run: () => Promise.reject(new Error("process timed out")) },
    "herdr-app",
  );
  expect(await slow.layoutSwitch("orch")).toEqual({
    ok: false,
    error: { message: "process timed out" },
  });
});

test("it runs the located absolute path, once located, and says so when that is missing", async () => {
  const proc = makeProcFake();
  proc.located.set("herdr-app", "/home/me/.local/bin/herdr-app");
  const app = new HerdrAppAdapter(proc, "herdr-app");
  proc.enqueue({ stdout: "{}", stderr: "", exitCode: 0 });
  proc.enqueue({ stdout: "", stderr: "no such file", exitCode: 127 });

  await app.layoutSwitch("orch");
  const missing = await app.layoutSwitch("orch");

  expect(proc.calls[0]?.command).toBe("/home/me/.local/bin/herdr-app");
  expect(missing.ok).toBe(false);
  if (!missing.ok) {
    expect(missing.error.message).toContain('cannot run "/home/me/.local/bin/herdr-app"');
    expect(missing.error.message).toContain("herdr.app");
  }
});

test("a command the locator cannot find is run as configured", async () => {
  const proc = makeProcFake();
  const app = new HerdrAppAdapter(proc, "herdr-app");
  proc.enqueue({ stdout: "{}", stderr: "", exitCode: 0 });

  await app.layoutSwitch("orch");

  expect(proc.calls[0]?.command).toBe("herdr-app");
});
