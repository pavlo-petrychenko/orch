import { describe, expect, test } from "bun:test";
import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";

import { locateCommand, ProcAdapter } from "./process.adapter.ts";

const proc = new ProcAdapter();

describe("ProcAdapter.run", () => {
  test("captures stdout, stderr and the exit code", async () => {
    const result = await proc.run("sh", ["-c", "echo out; echo err >&2; exit 3"], {});
    expect(result).toEqual({ stdout: "out\n", stderr: "err\n", exitCode: 3 });
  });

  test("feeds stdin and merges extra env over the process env", async () => {
    const result = await proc.run("sh", ["-c", 'cat; printf "%s" "$ORCH_PROBE"'], {
      input: "in:",
      env: { ORCH_PROBE: "set" },
    });
    expect(result.stdout).toBe("in:set");
  });

  test("a missing binary is exit 127, not a thrown error", async () => {
    const result = await proc.run("definitely-not-a-binary-orch", [], {});
    expect(result.exitCode).toBe(127);
  });

  test("a timeout rejects", async () => {
    await expect(proc.run("sleep", ["5"], { timeoutMs: 50 })).rejects.toThrow(
      "timed out",
    );
  });
});

describe("ProcAdapter process facts", () => {
  test("this process is alive and its pid is reported", () => {
    expect(proc.currentPid()).toBe(process.pid);
    expect(proc.selfCommand()).toEqual([process.execPath, Bun.main]);
    expect(proc.isAlive(process.pid)).toBe(true);
  });

  test("a pid nobody owns is not alive", async () => {
    const child = Bun.spawn(["true"]);
    await child.exited;
    expect(proc.isAlive(child.pid)).toBe(false);
  });

  test("uptime is a small non-negative number of milliseconds", () => {
    expect(proc.uptimeMs()).toBeGreaterThanOrEqual(0);
    expect(proc.uptimeMs()).toBeLessThan(60 * 60 * 1000);
  });
});

describe("ProcAdapter.spawn", () => {
  test("starts a child without waiting and kills it on demand", async () => {
    const spawned = new ProcAdapter().spawn("sleep", ["30"]);
    if (!spawned.ok) throw new Error(spawned.error);

    expect(spawned.value.pid).toBeGreaterThan(0);
    spawned.value.kill();
    expect(await spawned.value.exited).not.toBe(0);
  });

  test("a binary that does not exist is an error, not a throw", () => {
    const spawned = new ProcAdapter().spawn("/nonexistent/orch-no-such-binary", []);
    expect(spawned.ok).toBe(false);
  });
});

describe("locateCommand", () => {
  const home = mkdtempSync(`${tmpdir()}/orch-locate-`);
  mkdirSync(`${home}/.local/bin`, { recursive: true });
  writeFileSync(`${home}/.local/bin/orch-probe-tool`, "#!/bin/sh\n");
  chmodSync(`${home}/.local/bin/orch-probe-tool`, 0o755);

  test("a command with a slash is already a path", () => {
    expect(locateCommand("/x/y/tool", "/usr/bin", home)).toBe("/x/y/tool");
  });

  test("a launchd PATH without ~/.local/bin still finds a tool there", () => {
    expect(locateCommand("orch-probe-tool", "/usr/bin:/bin", home)).toBe(
      `${home}/.local/bin/orch-probe-tool`,
    );
  });

  test("PATH comes first, and a tool that is nowhere is null", () => {
    expect(locateCommand("sh", "/bin:/usr/bin", home)).toBe("/bin/sh");
    expect(locateCommand("orch-no-such-tool", "/usr/bin", home)).toBeNull();
  });
});
