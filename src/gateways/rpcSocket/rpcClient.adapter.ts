import { connect, type Socket } from "node:net";

import { JSONRPC_VERSION } from "@/core/constants/rpc.constants.ts";
import { RpcResponseSchema } from "@/core/schemas/rpc.schema.ts";
import type { RpcResponse } from "@/core/schemas/rpc.schema.ts";
import type { JsonValue } from "@/core/types/json.typedefs.ts";
import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";

import { LINE_DELIMITER } from "./rpcSocket.constants.ts";
import type { RpcClient, RpcTransportError } from "./rpcSocket.typedefs.ts";

type Waiter = {
  readonly resolve: (response: Result<RpcResponse, RpcTransportError>) => void;
  readonly timer: ReturnType<typeof setTimeout>;
};

function transportError(
  kind: RpcTransportError["kind"],
  message: string,
): Result<never, RpcTransportError> {
  return { ok: false, error: { kind, message } };
}

class SocketRpcClient implements RpcClient {
  private nextId = 1;
  private buffer = "";
  private closedReason: string | null = null;
  private readonly waiters = new Map<number, Waiter>();

  constructor(private readonly socket: Socket) {
    socket.setEncoding("utf-8");
    socket.on("data", (chunk: string) => this.onData(chunk));
    socket.on("error", (error) => this.onClosed(error.message));
    socket.on("close", () => this.onClosed("connection closed"));
  }

  call(
    method: string,
    params: JsonValue,
    timeoutMs: number,
  ): Promise<Result<RpcResponse, RpcTransportError>> {
    if (this.closedReason !== null) {
      return Promise.resolve(transportError("closed", this.closedReason));
    }
    const id = this.nextId;
    this.nextId += 1;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.waiters.delete(id);
        resolve(transportError("timeout", `${method} timed out after ${timeoutMs}ms`));
      }, timeoutMs);
      this.waiters.set(id, { resolve, timer });
      const line = JSON.stringify({ jsonrpc: JSONRPC_VERSION, id, method, params });
      this.socket.write(`${line}${LINE_DELIMITER}`);
    });
  }

  close(): void {
    this.socket.destroy();
  }

  private onData(chunk: string): void {
    this.buffer += chunk;
    let index = this.buffer.indexOf(LINE_DELIMITER);
    while (index !== -1) {
      const line = this.buffer.slice(0, index).trim();
      this.buffer = this.buffer.slice(index + 1);
      if (line !== "") this.onLine(line);
      index = this.buffer.indexOf(LINE_DELIMITER);
    }
  }

  private onLine(line: string): void {
    let parsed: ReturnType<typeof RpcResponseSchema.safeParse>;
    try {
      parsed = RpcResponseSchema.safeParse(JSON.parse(line));
    } catch {
      this.onClosed("the daemon sent a line that is not JSON");
      this.socket.destroy();
      return;
    }
    if (!parsed.success) {
      this.onClosed("the daemon sent an invalid JSON-RPC response");
      this.socket.destroy();
      return;
    }
    const id = parsed.data.id;
    const waiter = id === null ? undefined : this.waiters.get(Number(id));
    if (id === null || waiter === undefined) return;
    clearTimeout(waiter.timer);
    this.waiters.delete(Number(id));
    waiter.resolve({ ok: true, value: parsed.data });
  }

  private onClosed(reason: string): void {
    this.closedReason ??= reason;
    for (const [id, waiter] of this.waiters) {
      clearTimeout(waiter.timer);
      this.waiters.delete(id);
      waiter.resolve(transportError("closed", reason));
    }
  }
}

/** Connects to the daemon socket. A refused or missing socket is `unreachable`. */
export class RpcClientAdapter {
  connect(
    socketPath: AbsPath,
    timeoutMs: number,
  ): Promise<Result<RpcClient, RpcTransportError>> {
    return new Promise((resolve) => {
      const socket = connect(socketPath);
      const timer = setTimeout(() => {
        socket.destroy();
        resolve(transportError("timeout", `connecting to ${socketPath} timed out`));
      }, timeoutMs);
      socket.once("error", (error) => {
        clearTimeout(timer);
        resolve(transportError("unreachable", error.message));
      });
      socket.once("connect", () => {
        clearTimeout(timer);
        socket.removeAllListeners("error");
        resolve({ ok: true, value: new SocketRpcClient(socket) });
      });
    });
  }
}
