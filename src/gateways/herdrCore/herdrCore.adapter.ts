import { connect, type Socket } from "node:net";

import {
  HerdrEventParamsSchema,
  HerdrReadReplySchema,
  HerdrRpcReplySchema,
  HerdrSendReplySchema,
  HerdrTerminalListSchema,
  HerdrTerminalRecordSchema,
} from "@/core/schemas/herdrRpc.schema.ts";
import type { HerdrRpcReply } from "@/core/schemas/herdrRpc.schema.ts";
import { JsonValueSchema } from "@/core/schemas/json.schema.ts";
import type { JsonValue } from "@/core/types/json.typedefs.ts";
import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { describeIssues } from "@/core/utils/zod.utils.ts";

import {
  CALL_TIMEOUT_MS,
  CLAUDE_APP,
  CLAUDE_COMMAND,
  SPACE_ID_LABEL,
  SPACE_NAME_LABEL,
  SPACE_NAME_SEPARATOR,
  CONNECT_TIMEOUT_MS,
  DEFAULT_STATE_DIR,
  SOCKET_SUBPATH,
  STATUS_WORDS,
  TRUST_CURSOR,
  TRUST_FOOTER_LINES,
  TRUST_HEADERS,
  TRUST_REDRAW_MS,
  TRUST_YES,
} from "./herdrCore.constants.ts";
import type {
  HerdrCore,
  HerdrError,
  HerdrErrorKind,
  HerdrEvent,
  HerdrLabels,
  HerdrSendResult,
  HerdrSpace,
  HerdrStatusWord,
  HerdrSubscription,
  HerdrTerminal,
  TrustPrompt,
} from "./herdrCore.typedefs.ts";

const HELLO_ID = 1;
const CALL_ID = 2;

function failure(kind: HerdrErrorKind, message: string): Result<never, HerdrError> {
  return { ok: false, error: { kind, message } };
}

/** Where `hc` finds its core: the config override, then `HC_TERMINAL_SOCKET` (set in
 * every Herdr terminal), then `$XDG_STATE_HOME`, then `~/.local/state`. */
export function resolveHerdrSocket(
  override: string | null,
  envSocket: string | undefined,
  xdgStateHome: string | undefined,
  home: AbsPath,
): string {
  if (override !== null) return override;
  if (envSocket !== undefined && envSocket !== "") return envSocket;
  const stateDir =
    xdgStateHome !== undefined && xdgStateHome !== ""
      ? xdgStateHome
      : `${home}/${DEFAULT_STATE_DIR}`;
  return `${stateDir}/${SOCKET_SUBPATH}`;
}

export function toStatusWord(raw: string | null | undefined): HerdrStatusWord {
  return STATUS_WORDS.find((word) => word === raw) ?? "unknown";
}

/** Herdr sets `where` to `<space name> / <tab>` and `herdr.space` to the space id on
 * every terminal. The tab is the last segment, so a space name may hold the separator. */
function spaceOf(labels: HerdrLabels): HerdrSpace | null {
  const id = labels[SPACE_ID_LABEL];
  const where = labels[SPACE_NAME_LABEL];
  if (id === undefined || where === undefined) return null;
  const cut = where.lastIndexOf(SPACE_NAME_SEPARATOR);
  const name = cut === -1 ? where : where.slice(0, cut);
  return name === "" ? null : { id, name };
}

function toTerminal(raw: JsonValue | undefined): Result<HerdrTerminal, HerdrError> {
  const record = HerdrTerminalRecordSchema.safeParse(raw);
  if (!record.success) {
    return failure(
      "protocol",
      `unexpected terminal record: ${describeIssues(record.error)}`,
    );
  }
  const labels = record.data.labels ?? {};
  const live = record.data.state === "live";
  const runsClaude =
    record.data.status?.app === CLAUDE_APP ||
    record.data.foreground?.argv?.[0]?.split("/").at(-1) === CLAUDE_COMMAND;
  return {
    ok: true,
    value: {
      terminalId: record.data.address,
      live,
      status: toStatusWord(record.data.status?.state),
      statusKind: record.data.status?.kind ?? null,
      statusMsg: record.data.status?.msg ?? null,
      turn: record.data.turn ?? null,
      labels,
      createdMs: record.data.created_ms ?? null,
      space: spaceOf(labels),
      claude: live && runsClaude,
    },
  };
}

/** The trust dialog on a screen, with where its cursor is; null when it is not shown. */
export function readTrustPrompt(
  screen: string,
): (TrustPrompt & { readonly onYes: boolean }) | null {
  const lines = screen.split("\n").map((line) => line.trim());
  // The last dialog drawn is the one on screen; an answered one may linger above it.
  const header = lines.findLastIndex((line) => TRUST_HEADERS.includes(line));
  const yes = lines.findLastIndex((line) =>
    TRUST_YES.some((text) => line.includes(text)),
  );
  const below = lines
    .slice(yes + 1)
    .filter((line) => line !== "" && !line.startsWith("[hc]"));
  // A dialog on screen ends with its footer; more lines below are a shell after it.
  if (header === -1 || yes < header || below.length > TRUST_FOOTER_LINES) return null;
  const folder = lines.slice(header + 1).find((line) => line !== "");
  if (folder === undefined) return null;
  return { folder, onYes: lines[yes]?.startsWith(TRUST_CURSOR) ?? false };
}

function errorOf(reply: HerdrRpcReply): Result<never, HerdrError> | null {
  if (reply.error === undefined) return null;
  const kind = reply.error.data?.kind;
  if (kind === "not_found") return failure("not_found", reply.error.message);
  if (kind === "status_mismatch") return failure("status_mismatch", reply.error.message);
  return failure("rpc", reply.error.message);
}

/** One connection to the core: newline-delimited JSON-RPC, `hello` first. Replies are
 * matched by id; notifications go to `onNotification`. */
class HerdrConnection {
  private buffer = "";
  private readonly waiters = new Map<
    number,
    (reply: Result<HerdrRpcReply, HerdrError>) => void
  >();
  private closedReason: string | null = null;
  onNotification: (reply: HerdrRpcReply) => void = () => undefined;

  constructor(private readonly socket: Socket) {
    socket.setEncoding("utf-8");
    socket.on("data", (chunk: string) => this.onData(chunk));
    socket.on("error", (error) => this.onClosed(error.message));
    socket.on("close", () => this.onClosed("connection closed"));
  }

  static open(path: string): Promise<Result<HerdrConnection, HerdrError>> {
    return new Promise((resolve) => {
      const socket = connect(path);
      const timer = setTimeout(() => {
        socket.destroy();
        resolve(
          failure("unreachable", `connecting to the Herdr core at ${path} timed out`),
        );
      }, CONNECT_TIMEOUT_MS);
      socket.once("error", (error) => {
        clearTimeout(timer);
        resolve(failure("unreachable", `no Herdr core at ${path}: ${error.message}`));
      });
      socket.once("connect", () => {
        clearTimeout(timer);
        socket.removeAllListeners("error");
        resolve({ ok: true, value: new HerdrConnection(socket) });
      });
    });
  }

  call(
    id: number,
    method: string,
    params: JsonValue,
  ): Promise<Result<HerdrRpcReply, HerdrError>> {
    if (this.closedReason !== null) {
      return Promise.resolve(failure("unreachable", this.closedReason));
    }
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.waiters.delete(id);
        resolve(failure("unreachable", `${method} timed out after ${CALL_TIMEOUT_MS}ms`));
      }, CALL_TIMEOUT_MS);
      this.waiters.set(id, (reply) => {
        clearTimeout(timer);
        resolve(reply);
      });
      this.socket.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
    });
  }

  close(): void {
    this.socket.destroy();
  }

  private onData(chunk: string): void {
    this.buffer += chunk;
    let index = this.buffer.indexOf("\n");
    while (index !== -1) {
      const line = this.buffer.slice(0, index).trim();
      this.buffer = this.buffer.slice(index + 1);
      if (line !== "") this.onLine(line);
      index = this.buffer.indexOf("\n");
    }
  }

  private onLine(line: string): void {
    let reply: HerdrRpcReply;
    try {
      const parsed = HerdrRpcReplySchema.safeParse(JSON.parse(line));
      if (!parsed.success) return;
      reply = parsed.data;
    } catch {
      return;
    }
    const id = reply.id;
    if (id === undefined || id === null) {
      this.onNotification(reply);
      return;
    }
    const waiter = this.waiters.get(Number(id));
    this.waiters.delete(Number(id));
    waiter?.({ ok: true, value: reply });
  }

  private onClosed(reason: string): void {
    this.closedReason ??= reason;
    for (const [id, waiter] of this.waiters) {
      this.waiters.delete(id);
      waiter(failure("unreachable", reason));
    }
  }
}

/** The real `HerdrCore`. Every call opens its own connection, says `hello`, makes one
 * call and closes, so a restarted core never leaves a dead connection behind. A
 * subscription keeps its connection until `close`. Nothing connects at construction. */
export class HerdrCoreAdapter implements HerdrCore {
  constructor(private readonly socketPath: string) {}

  discover(): Promise<Result<JsonValue, HerdrError>> {
    return this.request("rpc.discover", {});
  }

  async terminalGet(terminalId: string): Promise<Result<HerdrTerminal, HerdrError>> {
    const reply = await this.request("terminal.get", { terminal: terminalId });
    return reply.ok ? toTerminal(reply.value) : reply;
  }

  async terminalList(
    labels: HerdrLabels,
  ): Promise<Result<readonly HerdrTerminal[], HerdrError>> {
    const reply = await this.request("terminal.list", { labels: { ...labels } });
    if (!reply.ok) return reply;
    const list = HerdrTerminalListSchema.safeParse(reply.value);
    if (!list.success) {
      return failure("protocol", `unexpected list reply: ${describeIssues(list.error)}`);
    }
    const terminals: HerdrTerminal[] = [];
    for (const raw of list.data.terminals) {
      const terminal = toTerminal(raw);
      if (!terminal.ok) return terminal;
      terminals.push(terminal.value);
    }
    return { ok: true, value: terminals };
  }

  async terminalSend(
    terminalId: string,
    text: string,
  ): Promise<Result<HerdrSendResult, HerdrError>> {
    const reply = await this.request("terminal.send", { terminal: terminalId, text });
    if (!reply.ok) return reply;
    const sent = HerdrSendReplySchema.safeParse(reply.value);
    if (!sent.success) {
      return failure("protocol", `unexpected send reply: ${describeIssues(sent.error)}`);
    }
    return {
      ok: true,
      value: { turn: sent.data.turn, status: sent.data.status ?? null },
    };
  }

  async terminalLabel(
    terminalId: string,
    labels: HerdrLabels,
  ): Promise<Result<HerdrTerminal, HerdrError>> {
    const reply = await this.request("terminal.label", {
      terminal: terminalId,
      labels: { ...labels },
    });
    return reply.ok ? toTerminal(reply.value) : reply;
  }

  async terminalKill(terminalId: string): Promise<Result<void, HerdrError>> {
    const reply = await this.request("terminal.kill", { terminal: terminalId });
    return reply.ok ? { ok: true, value: undefined } : reply;
  }

  async trustPrompt(terminalId: string): Promise<Result<TrustPrompt | null, HerdrError>> {
    const screen = await this.screen(terminalId);
    if (!screen.ok) return screen;
    const prompt = readTrustPrompt(screen.value);
    return { ok: true, value: prompt === null ? null : { folder: prompt.folder } };
  }

  /** Moves to Yes, reads the screen again, and confirms only when the cursor is on
   * Yes: a key sent before the dialog takes input is lost, and Enter on the default
   * "No, exit" quits the session. False means "not answered yet, ask again". */
  async acceptTrust(
    terminalId: string,
    folder: string,
  ): Promise<Result<boolean, HerdrError>> {
    const shown = await this.shownTrust(terminalId, folder);
    if (!shown.ok || shown.value === null) return { ok: true, value: false };
    if (!shown.value.onYes) {
      const moved = await this.request("terminal.keys", {
        terminal: terminalId,
        keys: ["down"],
      });
      if (!moved.ok) return moved;
      await new Promise((resolve) => setTimeout(resolve, TRUST_REDRAW_MS));
      const again = await this.shownTrust(terminalId, folder);
      if (!again.ok || again.value?.onYes !== true) return { ok: true, value: false };
    }
    const pressed = await this.request("terminal.keys", {
      terminal: terminalId,
      keys: ["enter"],
    });
    return pressed.ok ? { ok: true, value: true } : pressed;
  }

  private async shownTrust(
    terminalId: string,
    folder: string,
  ): Promise<Result<{ readonly onYes: boolean } | null, HerdrError>> {
    const screen = await this.screen(terminalId);
    if (!screen.ok) return screen;
    const prompt = readTrustPrompt(screen.value);
    return { ok: true, value: prompt?.folder === folder ? prompt : null };
  }

  async subscribe(
    labels: HerdrLabels,
    onEvent: (event: HerdrEvent) => void,
  ): Promise<Result<HerdrSubscription, HerdrError>> {
    const opened = await this.greeted();
    if (!opened.ok) return opened;
    const connection = opened.value;
    connection.onNotification = (reply) => {
      if (reply.method !== "event") return;
      const params = HerdrEventParamsSchema.safeParse(reply.params);
      if (!params.success) return;
      onEvent({
        seq: params.data.seq,
        kind: params.data.type,
        terminalId: params.data.terminal ?? null,
        payload: params.data.data ?? null,
      });
    };
    const reply = await connection.call(CALL_ID, "events.subscribe", {
      labels: { ...labels },
    });
    const result = reply.ok ? (errorOf(reply.value) ?? reply) : reply;
    if (!result.ok) {
      connection.close();
      return result;
    }
    return { ok: true, value: { close: () => connection.close() } };
  }

  private async screen(terminalId: string): Promise<Result<string, HerdrError>> {
    const reply = await this.request("terminal.read", { terminal: terminalId });
    if (!reply.ok) return reply;
    const read = HerdrReadReplySchema.safeParse(reply.value);
    if (!read.success) {
      return failure("protocol", `unexpected read reply: ${describeIssues(read.error)}`);
    }
    return { ok: true, value: read.data.text };
  }

  private async greeted(): Promise<Result<HerdrConnection, HerdrError>> {
    const opened = await HerdrConnection.open(this.socketPath);
    if (!opened.ok) return opened;
    const hello = await opened.value.call(HELLO_ID, "hello", {});
    const failed = hello.ok ? errorOf(hello.value) : hello;
    if (failed !== null) {
      opened.value.close();
      return failed;
    }
    return opened;
  }

  private async request(
    method: string,
    params: JsonValue,
  ): Promise<Result<JsonValue, HerdrError>> {
    const opened = await this.greeted();
    if (!opened.ok) return opened;
    try {
      const reply = await opened.value.call(CALL_ID, method, params);
      if (!reply.ok) return reply;
      const failed = errorOf(reply.value);
      if (failed !== null) return failed;
      return { ok: true, value: JsonValueSchema.parse(reply.value.result ?? null) };
    } finally {
      opened.value.close();
    }
  }
}
