import { afterEach, describe, expect, test } from "bun:test";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

import { joinAbs } from "@/core/utils/paths.utils.ts";
import { createTempDir, type TempDir } from "@/testing/utils/tempDir.utils.ts";

/** End to end: the real entry file in a real process, with `ORCH_HOME` in a temp
 * folder so nothing here can reach the user's home. */
const MAIN = new URL("./main.ts", import.meta.url).pathname;

let tempDir: TempDir | null = null;
const daemons: Bun.Subprocess[] = [];

afterEach(async () => {
  const stopping = daemons.splice(0);
  for (const daemon of stopping) daemon.kill("SIGKILL");
  await Promise.all(stopping.map((daemon) => daemon.exited));
  tempDir?.remove();
  tempDir = null;
});

function home(): TempDir {
  tempDir = createTempDir("orch-e2e");
  return tempDir;
}

function env(orchHome: string) {
  const base = Object.fromEntries(
    Object.entries(process.env).filter(
      (entry): entry is [string, string] =>
        entry[1] !== undefined && entry[0] !== "HC_TERMINAL_ID",
    ),
  );
  return { ...base, ORCH_HOME: orchHome };
}

async function orch(
  orchHome: string,
  args: readonly string[],
  stdin = "",
  terminal: string | null = null,
) {
  const child = Bun.spawn(["bun", MAIN, ...args], {
    env:
      terminal === null ? env(orchHome) : { ...env(orchHome), HC_TERMINAL_ID: terminal },
    stdin: new Blob([stdin]),
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  return { stdout, stderr, exitCode };
}

async function startDaemon(orchHome: string) {
  const daemon = Bun.spawn(["bun", MAIN, "daemon", "run"], {
    env: env(orchHome),
    stdout: "pipe",
    stderr: "pipe",
  });
  daemons.push(daemon);
  const reader = daemon.stdout.getReader();
  const first = await reader.read();
  reader.releaseLock();
  return { daemon, banner: new TextDecoder().decode(first.value) };
}

describe("orch daemon and ping", () => {
  test("ping answers while a daemon runs, a second daemon refuses, and ping fails cleanly after the daemon dies", async () => {
    const { path } = home();

    const { daemon, banner } = await startDaemon(path);
    expect(banner).toContain(`orchd 0.1.0 listening on ${joinAbs(path, "orch.sock")}`);

    const ping = await orch(path, ["ping"]);
    expect(ping.exitCode).toBe(0);
    expect(ping.stdout).toContain(`orchd 0.1.0 up`);
    expect(ping.stdout).toContain(`pid ${daemon.pid}`);

    const second = await orch(path, ["daemon", "run"]);
    expect(second.exitCode).toBe(1);
    expect(second.stderr).toContain(`already running (pid ${daemon.pid}`);

    daemon.kill("SIGKILL");
    await daemon.exited;

    const down = await orch(path, ["ping"]);
    expect(down.exitCode).toBe(1);
    expect(down.stdout).toBe("");
    expect(down.stderr).toContain("orch daemon is not answering");
  });

  test("a daemon stopped by SIGTERM removes its socket and lock, and a new one starts at once", async () => {
    const { path } = home();
    const { daemon } = await startDaemon(path);

    daemon.kill("SIGTERM");
    await daemon.exited;

    expect(await Bun.file(joinAbs(path, "orch.sock")).exists()).toBe(false);
    expect(await Bun.file(joinAbs(path, "orchd.pid")).exists()).toBe(false);
    const { daemon: again } = await startDaemon(path);
    expect((await orch(path, ["ping"])).exitCode).toBe(0);
    again.kill("SIGTERM");
  });

  test("after a killed daemon (stale lock and socket) a new daemon takes over", async () => {
    const { path } = home();
    const { daemon } = await startDaemon(path);
    daemon.kill("SIGKILL");
    await daemon.exited;

    const { banner } = await startDaemon(path);

    expect(banner).toContain("listening");
    expect((await orch(path, ["ping"])).exitCode).toBe(0);
  });
});

describe("orch commands without a daemon", () => {
  test("help, version and a usage error", async () => {
    const { path } = home();

    const help = await orch(path, ["help"]);
    const version = await orch(path, ["version"]);
    const unknown = await orch(path, ["nope"]);

    expect(help.stdout).toContain("orch_ping");
    expect(version.stdout).toBe("orch 0.1.0 (protocol 1)\n");
    expect(unknown.exitCode).toBe(2);
  });
});

describe("orch --help on a command", () => {
  test("install --help prints its usage and changes nothing: no file in the home, none in ORCH_HOME", async () => {
    const { path } = home();
    const fakeHome = createTempDir("orch-h");
    try {
      const child = Bun.spawn(["bun", MAIN, "install", "--help"], {
        env: { ...env(path), HOME: fakeHome.path },
        stdout: "pipe",
        stderr: "pipe",
      });
      const [stdout, exitCode] = await Promise.all([
        new Response(child.stdout).text(),
        child.exited,
      ]);

      expect(exitCode).toBe(0);
      expect(stdout).toContain("usage: orch install ");
      expect(stdout).toContain("add orch's hooks and MCP server");
      // Bun itself caches under the home it is given; anything else would be orch's.
      const written = [
        ...new Bun.Glob("**/*").scanSync({ cwd: fakeHome.path, dot: true }),
      ];
      expect(written.filter((file) => !file.startsWith("Library/Caches/bun/"))).toEqual(
        [],
      );
      expect([...new Bun.Glob("**/*").scanSync({ cwd: path, dot: true })]).toEqual([]);
    } finally {
      fakeHome.remove();
    }
  });

  test("an unknown flag is exit 2, and mcp and hook answer --help without serving or forwarding", async () => {
    const { path } = home();

    const unknown = await orch(path, ["install", "--bogus"]);
    const mcp = await orch(path, ["mcp", "--help"]);
    const hook = await orch(path, ["hook", "--help"], "", "t-e2e");

    expect(unknown.exitCode).toBe(2);
    expect(unknown.stderr).toContain("unknown flag: --bogus");
    expect(mcp.stdout).toContain("usage: orch mcp");
    expect(hook.stdout).toContain("usage: orch hook <event>");
    expect([mcp.exitCode, hook.exitCode]).toEqual([0, 0]);
    expect(await Bun.file(joinAbs(path, "spool")).exists()).toBe(false);
  });
});

describe("orch hook", () => {
  test("with no daemon the event is spooled and the exit code is 0", async () => {
    const { path } = home();

    const result = await orch(path, ["hook", "Stop"], '{"session_id":"s1"}', "t-e2e");
    const outside = await orch(path, ["hook", "Stop"], '{"session_id":"s2"}');

    expect(result.exitCode).toBe(0);
    expect(outside.exitCode).toBe(0);
    const spooled = [...new Bun.Glob("*.json").scanSync(joinAbs(path, "spool"))];
    expect(spooled).toHaveLength(1);
    const envelope = JSON.parse(
      await Bun.file(joinAbs(path, "spool", spooled[0] ?? "")).text(),
    );
    expect(envelope).toMatchObject({ event: "Stop", payload: { session_id: "s1" } });
  });

  test("with a daemon the event is delivered and nothing is spooled", async () => {
    const { path } = home();
    await startDaemon(path);

    const result = await orch(
      path,
      ["hook", "SessionStart"],
      '{"session_id":"s1"}',
      "t-e2e",
    );

    expect(result.exitCode).toBe(0);
    expect(await Bun.file(joinAbs(path, "spool")).exists()).toBe(false);
  });

  test("a broken config never breaks a hook", async () => {
    const { path } = home();
    await Bun.write(joinAbs(path, "config.toml"), "this is = = not toml");

    const hook = await orch(path, ["hook", "Stop"], "{}");
    const command = await orch(path, ["ping"]);

    expect(hook.exitCode).toBe(0);
    expect(command.exitCode).toBe(1);
    expect(command.stderr).toContain("config.toml");
  });
});

describe("orch mcp over stdio", () => {
  test("answers initialize and tools/list with orch_ping, and a call reaches the daemon", async () => {
    const { path } = home();
    const { banner } = await startDaemon(path);
    expect(banner).toContain("listening");

    const transport = new StdioClientTransport({
      command: "bun",
      args: [MAIN, "mcp"],
      env: env(path),
    });
    const client = new Client({ name: "e2e", version: "0" });
    await client.connect(transport);
    try {
      const listed = await client.listTools();
      expect(listed.tools.map((tool) => tool.name).toSorted()).toEqual([
        "agent_close",
        "agent_message",
        "agent_release",
        "agent_resume",
        "agent_spawn",
        "orch_attach_image",
        "orch_config_get",
        "orch_config_set",
        "orch_event_ask_reply",
        "orch_event_create",
        "orch_event_list",
        "orch_event_resolve",
        "orch_event_update",
        "orch_event_wait",
        "orch_expect",
        "orch_grant_record",
        "orch_grants_list",
        "orch_lock_acquire",
        "orch_lock_release",
        "orch_ping",
        "orch_render_diagram",
        "orch_status",
        "orch_status_set",
        "orch_wake_ack",
        "orch_wake_me",
        "orchestrator_close",
        "orchestrator_new",
      ]);

      const called = await client.callTool({ name: "orch_ping", arguments: {} });
      expect(called.isError).toBeFalsy();
      expect(JSON.stringify(called.content)).toContain("pong");
    } finally {
      await client.close();
    }
  });

  test("orch_config_set takes a JSON number for a numeric setting, and a string that holds one", async () => {
    const { path } = home();
    await startDaemon(path);
    const transport = new StdioClientTransport({
      command: "bun",
      args: [MAIN, "mcp"],
      env: env(path),
    });
    const client = new Client({ name: "e2e", version: "0" });
    await client.connect(transport);
    try {
      const number = await client.callTool({
        name: "orch_config_set",
        arguments: { path: "wakes.coalesce_s", value: 9 },
      });
      const text = await client.callTool({
        name: "orch_config_set",
        arguments: { path: "wakes.coalesce_s", value: "7" },
      });
      const read = await orch(path, ["config", "get", "wakes.coalesce_s"]);

      expect(number.isError).toBeFalsy();
      expect(JSON.stringify(number.content)).toContain(String.raw`\"value\":9`);
      expect(text.isError).toBeFalsy();
      expect(read.stdout).toContain("7");
    } finally {
      await client.close();
    }
  });

  test("with no daemon the tool list still works and a call is a clean tool error", async () => {
    const { path } = home();
    const transport = new StdioClientTransport({
      command: "bun",
      args: [MAIN, "mcp"],
      env: env(path),
    });
    const client = new Client({ name: "e2e", version: "0" });
    await client.connect(transport);
    try {
      expect((await client.listTools()).tools).toHaveLength(27);
      const called = await client.callTool({ name: "orch_ping", arguments: {} });
      expect(called.isError).toBe(true);
    } finally {
      await client.close();
    }
  });
});
