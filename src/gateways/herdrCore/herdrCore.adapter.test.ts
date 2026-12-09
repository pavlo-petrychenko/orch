import { afterEach, describe, expect, test } from "bun:test";
import { createServer, type Server, type Socket } from "node:net";

import type { JsonValue } from "@/core/types/json.typedefs.ts";
import { joinAbs, tryAbsPath } from "@/core/utils/paths.utils.ts";
import { createTempDir, type TempDir } from "@/testing/utils/tempDir.utils.ts";

import {
  HerdrCoreAdapter,
  readTrustPrompt,
  resolveHerdrSocket,
  toStatusWord,
} from "./herdrCore.adapter.ts";

/** The dialog as Claude Code 2.1.337 drew it on a fresh start. */
const TRUST_SCREEN = [
  "────────────────────────",
  " Accessing workspace:",
  "",
  " /private/tmp/om2/probe1",
  "",
  " Quick safety check: Is this a project you created or one you trust?",
  "",
  " ❯ No, exit",
  "   Yes, I trust this folder",
  "",
  " Enter to confirm · Esc to cancel",
].join("\n");

type Request = { id: number; method: string; params: JsonValue };
type Answer = (request: Request, socket: Socket) => JsonValue;

const RECORD = {
  address: "t4",
  state: "live",
  status: { app: "claude-code", state: "done" },
  turn: 9,
  labels: { "orch.owner": "billing" },
  cols: 120,
};

const ERROR_DATA = new Map([
  ["terminal.get", { kind: "not_found" }],
  ["terminal.send", { kind: "status_mismatch" }],
]);

let tempDir: TempDir | null = null;
let server: Server | null = null;
const requests: Request[] = [];

afterEach(async () => {
  await new Promise<void>((resolve) =>
    server === null ? resolve() : server.close(() => resolve()),
  );
  server = null;
  tempDir?.remove();
  tempDir = null;
  requests.length = 0;
});

async function fakeCore(answer: Answer): Promise<string> {
  tempDir = createTempDir("orch-hc");
  const path = joinAbs(tempDir.path, "core.sock");
  server = createServer((socket) => {
    socket.setEncoding("utf-8");
    let buffer = "";
    socket.on("data", (chunk: string) => {
      buffer += chunk;
      let index = buffer.indexOf("\n");
      while (index !== -1) {
        const request: Request = JSON.parse(buffer.slice(0, index));
        buffer = buffer.slice(index + 1);
        requests.push(request);
        const reply =
          request.method === "hello"
            ? { jsonrpc: "2.0", id: request.id, result: { version: "0.1.23" } }
            : answer(request, socket);
        socket.write(`${JSON.stringify(reply)}\n`);
        index = buffer.indexOf("\n");
      }
    });
  });
  await new Promise<void>((resolve) => server?.listen(path, () => resolve()));
  return path;
}

const result = (request: Request, value: JsonValue) => ({
  jsonrpc: "2.0",
  id: request.id,
  result: value,
});

describe("HerdrCoreAdapter", () => {
  test("terminalGet says hello first, then reads the record", async () => {
    const adapter = new HerdrCoreAdapter(
      await fakeCore((request) => result(request, RECORD)),
    );

    const got = await adapter.terminalGet("t4");

    expect(requests.map((request) => request.method)).toEqual(["hello", "terminal.get"]);
    expect(requests[1]?.params).toEqual({ terminal: "t4" });
    expect(got).toEqual({
      ok: true,
      value: {
        terminalId: "t4",
        live: true,
        status: "done",
        statusKind: null,
        statusMsg: null,
        turn: 9,
        labels: { "orch.owner": "billing" },
        createdMs: null,
        space: null,
        claude: true,
      },
    });
  });

  test("a record names its space from the labels Herdr sets, and what a blocked program waits on", async () => {
    const adapter = new HerdrCoreAdapter(
      await fakeCore((request) =>
        result(request, {
          ...RECORD,
          status: { app: "claude-code", state: "blocked", kind: "permission" },
          created_ms: 1700,
          labels: { "herdr.space": "sp1", where: "my / space / 2" },
        }),
      ),
    );

    const got = await adapter.terminalGet("t4");

    expect(got.ok ? got.value : null).toMatchObject({
      status: "blocked",
      statusKind: "permission",
      createdMs: 1700,
      space: { id: "sp1", name: "my / space" },
    });
  });

  test("a terminal is a Claude when its status app or its program says so, and only while live", async () => {
    const records = [
      { address: "t1", state: "live", status: { app: "claude-code", state: "idle" } },
      { address: "t2", state: "live", foreground: { argv: ["/bin/claude"] } },
      { address: "t3", state: "live", foreground: { argv: ["bash"] } },
      { address: "t4", state: "finished", status: { app: "claude-code", state: "done" } },
    ];
    const adapter = new HerdrCoreAdapter(
      await fakeCore((request) => result(request, { terminals: records })),
    );

    const listed = await adapter.terminalList({ "herdr.space": "sp1" });

    expect(requests[1]).toMatchObject({
      method: "terminal.list",
      params: { labels: { "herdr.space": "sp1" } },
    });
    expect(listed.ok ? listed.value.map((terminal) => terminal.claude) : null).toEqual([
      true,
      true,
      false,
      false,
    ]);
  });

  test("a list reply that is not a list is a protocol error", async () => {
    const adapter = new HerdrCoreAdapter(
      await fakeCore((request) => result(request, { terminals: [{ nope: 1 }] })),
    );

    const listed = await adapter.terminalList({});

    expect(listed.ok ? "" : listed.error.kind).toBe("protocol");
  });

  test("terminalSend passes neither `if` nor `force`", async () => {
    const adapter = new HerdrCoreAdapter(
      await fakeCore((request) =>
        result(request, { started: true, status: "done", turn: 3 }),
      ),
    );

    const sent = await adapter.terminalSend("t4", "wake up");

    expect(requests[1]?.params).toEqual({ terminal: "t4", text: "wake up" });
    expect(sent).toEqual({ ok: true, value: { turn: 3, status: "done" } });
  });

  test("terminalLabel sends labels as an object", async () => {
    const adapter = new HerdrCoreAdapter(
      await fakeCore((request) => result(request, RECORD)),
    );

    const labelled = await adapter.terminalLabel("t4", { "orch.owner": "billing" });

    expect(requests[1]?.params).toEqual({
      terminal: "t4",
      labels: { "orch.owner": "billing" },
    });
    expect(labelled.ok).toBe(true);
  });

  test("Herdr's error kinds map to orch's", async () => {
    const adapter = new HerdrCoreAdapter(
      await fakeCore((request) => ({
        jsonrpc: "2.0",
        id: request.id,
        error: {
          code: -32000,
          message: "refused",
          data: ERROR_DATA.get(request.method) ?? null,
        },
      })),
    );

    expect((await adapter.terminalGet("t9")).ok ? "" : "not_found").toBe("not_found");
    const sent = await adapter.terminalSend("t4", "x");
    expect(sent.ok ? null : sent.error.kind).toBe("status_mismatch");
    const discovered = await adapter.discover();
    expect(discovered.ok ? null : discovered.error.kind).toBe("rpc");
  });

  test("a reply of the wrong shape is a protocol error", async () => {
    const adapter = new HerdrCoreAdapter(
      await fakeCore((request) => result(request, { nothing: true })),
    );

    const got = await adapter.terminalGet("t4");
    const sent = await adapter.terminalSend("t4", "x");

    expect(got.ok ? null : got.error.kind).toBe("protocol");
    expect(sent.ok ? null : sent.error.kind).toBe("protocol");
  });

  test("discover returns the method list as JSON", async () => {
    const adapter = new HerdrCoreAdapter(
      await fakeCore((request) =>
        result(request, { methods: [{ name: "terminal.get" }] }),
      ),
    );

    expect(await adapter.discover()).toEqual({
      ok: true,
      value: { methods: [{ name: "terminal.get" }] },
    });
  });

  test("the trust dialog is read off the screen; Enter only once the cursor is on Yes", async () => {
    const onYes = TRUST_SCREEN.replace("❯ No, exit", "  No, exit").replace(
      "  Yes, I trust",
      "❯ Yes, I trust",
    );
    let moves = 0;
    let screen = TRUST_SCREEN;
    const adapter = new HerdrCoreAdapter(
      await fakeCore((request) => {
        if (request.method === "terminal.read") {
          return result(request, { text: screen, complete: true, how: "screen" });
        }
        // The first Down is lost, as when the dialog is not taking input yet.
        moves += 1;
        if (moves > 1) screen = onYes;
        return result(request, { status: "blocked", turn: 0 });
      }),
    );

    const shown = await adapter.trustPrompt("t1");
    const early = await adapter.acceptTrust("t1", "/private/tmp/om2/probe1");
    const accepted = await adapter.acceptTrust("t1", "/private/tmp/om2/probe1");
    const elsewhere = await adapter.acceptTrust("t1", "/somewhere/else");

    expect(shown).toEqual({ ok: true, value: { folder: "/private/tmp/om2/probe1" } });
    expect(early).toEqual({ ok: true, value: false });
    expect(accepted).toEqual({ ok: true, value: true });
    expect(elsewhere).toEqual({ ok: true, value: false });
    expect(
      requests
        .filter((request) => request.method === "terminal.keys")
        .map((request) => JSON.stringify(request.params)),
    ).toEqual([
      '{"terminal":"t1","keys":["down"]}',
      '{"terminal":"t1","keys":["down"]}',
      '{"terminal":"t1","keys":["enter"]}',
    ]);
  });

  test("terminalKill ends the program; a read of the wrong shape is a protocol error", async () => {
    const adapter = new HerdrCoreAdapter(
      await fakeCore((request) => result(request, RECORD)),
    );

    expect(await adapter.terminalKill("t4")).toEqual({ ok: true, value: undefined });
    const shown = await adapter.trustPrompt("t4");
    expect(shown.ok ? null : shown.error.kind).toBe("protocol");
    expect(requests.map((request) => request.method)).toContain("terminal.kill");
  });

  test("no core on the socket is `unreachable`, never a throw", async () => {
    tempDir = createTempDir("orch-hc");
    const adapter = new HerdrCoreAdapter(joinAbs(tempDir.path, "none.sock"));

    const got = await adapter.terminalGet("t4");
    const subscribed = await adapter.subscribe({}, () => undefined);

    expect(got.ok ? null : got.error.kind).toBe("unreachable");
    expect(subscribed.ok ? null : subscribed.error.kind).toBe("unreachable");
  });

  test("subscribe filters by a label object and delivers events until closed", async () => {
    const adapter = new HerdrCoreAdapter(
      await fakeCore((request, socket) => {
        setTimeout(() => {
          socket.write(
            `${JSON.stringify({ method: "heartbeat", params: { seq: 5 } })}\n`,
          );
          socket.write(
            `${JSON.stringify({
              method: "event",
              params: {
                type: "turn",
                terminal: "t4",
                seq: 44,
                data: { state: "done", turn: 4 },
              },
            })}\n`,
          );
        }, 5);
        return result(request, { channel: null, seq: 12, terminals: [] });
      }),
    );
    const events: { kind: string; terminalId: string | null }[] = [];

    const subscribed = await adapter.subscribe({ "orch.owner": "billing" }, (event) =>
      events.push({ kind: event.kind, terminalId: event.terminalId }),
    );
    await Bun.sleep(50);

    expect(requests[1]).toMatchObject({
      method: "events.subscribe",
      params: { labels: { "orch.owner": "billing" } },
    });
    expect(events).toEqual([{ kind: "turn", terminalId: "t4" }]);
    if (subscribed.ok) subscribed.value.close();
  });

  test("a refused subscription is an error and closes its connection", async () => {
    const adapter = new HerdrCoreAdapter(
      await fakeCore((request) => ({
        jsonrpc: "2.0",
        id: request.id,
        error: { code: -32602, message: "bad labels" },
      })),
    );

    const subscribed = await adapter.subscribe({ a: "b" }, () => undefined);

    expect(subscribed.ok ? null : subscribed.error.message).toBe("bad labels");
  });
});

describe("resolveHerdrSocket", () => {
  const home = tryAbsPath("/Users/me");
  if (home === null) throw new Error("not absolute");

  test("the config override wins, then HC_TERMINAL_SOCKET, then XDG_STATE_HOME, then ~/.local/state", () => {
    expect(resolveHerdrSocket("/o.sock", "/e.sock", "/x", home)).toBe("/o.sock");
    expect(resolveHerdrSocket(null, "/e.sock", "/x", home)).toBe("/e.sock");
    expect(resolveHerdrSocket(null, "", "/x", home)).toBe(
      "/x/herdr-core/default/default.sock",
    );
    expect(resolveHerdrSocket(null, undefined, undefined, home)).toBe(
      "/Users/me/.local/state/herdr-core/default/default.sock",
    );
  });
});

test("a status word Herdr does not document reads as unknown", () => {
  expect(toStatusWord("done")).toBe("done");
  expect(toStatusWord("review")).toBe("unknown");
  expect(toStatusWord(null)).toBe("unknown");
});

describe("readTrustPrompt", () => {
  test("finds the folder and where the cursor is; any other screen is null", () => {
    expect(readTrustPrompt(TRUST_SCREEN)).toEqual({
      folder: "/private/tmp/om2/probe1",
      onYes: false,
    });
    expect(
      readTrustPrompt(
        TRUST_SCREEN.replace("❯ No, exit", "  No, exit").replace(
          "  Yes, I trust",
          "❯ Yes, I trust",
        ),
      )?.onYes,
    ).toBe(true);
    expect(readTrustPrompt("❯ Reply with just: pong")).toBeNull();
    const inShell = [
      TRUST_SCREEN,
      "Claude Code didn't start because this folder isn't trusted.",
      "/private/tmp/om2/probe1 ❯",
      "/private/tmp/om2/probe1 ❯",
    ].join("\n");
    expect(readTrustPrompt(inShell)).toBeNull();
    const addDir = [
      TRUST_SCREEN,
      " Adding a new directory:",
      "",
      " /private/tmp/om2/oh/orchestrators/t1",
      "",
      " ❯ No, exit",
      "   Yes, add it",
    ].join("\n");
    const inRepo = TRUST_SCREEN.replace(
      "Yes, I trust this folder",
      "Yes, I trust this folder and its repository",
    );
    expect(readTrustPrompt(inRepo)?.folder).toBe("/private/tmp/om2/probe1");
    expect(readTrustPrompt(addDir)).toEqual({
      folder: "/private/tmp/om2/oh/orchestrators/t1",
      onYes: false,
    });
    expect(readTrustPrompt(" Accessing workspace:\n\n")).toBeNull();
  });
});
