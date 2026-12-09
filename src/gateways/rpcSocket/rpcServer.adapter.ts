import { createServer, type Socket } from "node:net";

import {
  JSONRPC_VERSION,
  RPC_INTERNAL_ERROR,
  RPC_INVALID_REQUEST,
  RPC_PARSE_ERROR,
} from "@/core/constants/rpc.constants.ts";
import { RpcRequestSchema } from "@/core/schemas/rpc.schema.ts";
import type { RpcRequest, RpcResponse } from "@/core/schemas/rpc.schema.ts";
import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";

import { LINE_DELIMITER, MAX_LINE_BYTES } from "./rpcSocket.constants.ts";
import type {
  ConnectionId,
  RpcHandlers,
  RpcServerHandle,
  RpcTransportError,
} from "./rpcSocket.typedefs.ts";

function failure(code: number, message: string): RpcResponse {
  return { jsonrpc: JSONRPC_VERSION, id: null, error: { code, message } };
}

function parseRequestLine(line: string): Result<RpcRequest, RpcResponse> {
  let parsed: ReturnType<typeof RpcRequestSchema.safeParse>;
  try {
    parsed = RpcRequestSchema.safeParse(JSON.parse(line));
  } catch {
    return { ok: false, error: failure(RPC_PARSE_ERROR, "parse error: not JSON") };
  }
  if (!parsed.success) {
    return { ok: false, error: failure(RPC_INVALID_REQUEST, "invalid request") };
  }
  return { ok: true, value: parsed.data };
}

/** Newline-delimited JSON-RPC 2.0 server over a unix socket (`node:net`). Requests on
 * one connection are answered in order; a malformed line gets an error response and
 * the connection stays open. */
export class RpcServerAdapter {
  private nextConnection: ConnectionId = 1;

  serve(
    socketPath: AbsPath,
    handlers: RpcHandlers,
  ): Promise<Result<RpcServerHandle, RpcTransportError>> {
    return new Promise((resolve) => {
      const sockets = new Set<Socket>();
      const server = createServer((socket) => {
        sockets.add(socket);
        socket.once("close", () => sockets.delete(socket));
        this.attach(socket, handlers);
      });
      server.once("error", (error) => {
        resolve({ ok: false, error: { kind: "unreachable", message: error.message } });
      });
      server.listen(socketPath, () => {
        resolve({
          ok: true,
          value: {
            close: () =>
              new Promise((closed) => {
                for (const socket of sockets) socket.destroy();
                server.close(() => closed());
              }),
          },
        });
      });
    });
  }

  private attach(socket: Socket, handlers: RpcHandlers): void {
    const connection = this.nextConnection;
    this.nextConnection += 1;
    socket.setEncoding("utf-8");
    let buffer = "";
    let chain: Promise<void> = Promise.resolve();

    const reply = (response: RpcResponse): void => {
      if (!socket.destroyed) socket.write(`${JSON.stringify(response)}${LINE_DELIMITER}`);
    };
    const answer = async (line: string): Promise<void> => {
      const request = parseRequestLine(line);
      if (!request.ok) {
        reply(request.error);
        return;
      }
      try {
        reply(await handlers.onRequest(request.value, connection));
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        reply({
          jsonrpc: JSONRPC_VERSION,
          id: request.value.id,
          error: { code: RPC_INTERNAL_ERROR, message: reason },
        });
      }
    };

    socket.on("data", (chunk: string) => {
      buffer += chunk;
      if (buffer.length > MAX_LINE_BYTES) {
        socket.destroy();
        return;
      }
      let index = buffer.indexOf(LINE_DELIMITER);
      while (index !== -1) {
        const line = buffer.slice(0, index).trim();
        buffer = buffer.slice(index + 1);
        if (line !== "") chain = chain.then(() => answer(line));
        index = buffer.indexOf(LINE_DELIMITER);
      }
    });
    socket.on("error", () => socket.destroy());
    socket.once("close", () => handlers.onClose(connection));
  }
}
