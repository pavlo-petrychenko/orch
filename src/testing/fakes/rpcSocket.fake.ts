import { JSONRPC_VERSION } from "@/core/constants/rpc.constants.ts";
import type { RpcResponse } from "@/core/schemas/rpc.schema.ts";
import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import type {
  ConnectionId,
  RpcHandlers,
  RpcSocket,
} from "@/gateways/rpcSocket/rpcSocket.typedefs.ts";

export type RpcSocketFake = RpcSocket & {
  /** Socket paths a server is currently serving. */
  readonly serving: () => readonly string[];
  /** Makes the next `serve` fail, as a path that is in use or too long would. */
  readonly failNextServe: (message: string) => void;
};

/** An in-memory `RpcSocket`: `connect` reaches the handlers registered by `serve` on
 * the same path directly, with no real socket, and drops the connection on `close`. */
export function makeRpcSocketFake(): RpcSocketFake {
  const servers = new Map<string, RpcHandlers>();
  let nextConnection: ConnectionId = 1;
  let serveFailure: string | null = null;

  return {
    serving: () => [...servers.keys()],
    failNextServe: (message) => {
      serveFailure = message;
    },
    serve: (socketPath: AbsPath, handlers) => {
      if (serveFailure !== null) {
        const message = serveFailure;
        serveFailure = null;
        return Promise.resolve({ ok: false, error: { kind: "unreachable", message } });
      }
      servers.set(socketPath, handlers);
      return Promise.resolve({
        ok: true,
        value: {
          close: () => {
            servers.delete(socketPath);
            return Promise.resolve();
          },
        },
      });
    },
    connect: (socketPath: AbsPath) => {
      const handlers = servers.get(socketPath);
      if (handlers === undefined) {
        return Promise.resolve({
          ok: false,
          error: { kind: "unreachable", message: `connect ENOENT ${socketPath}` },
        });
      }
      const connection = nextConnection;
      nextConnection += 1;
      let nextId = 1;
      let closed = false;
      return Promise.resolve({
        ok: true,
        value: {
          call: async (method, params, timeoutMs) => {
            if (closed) {
              return {
                ok: false,
                error: { kind: "closed", message: "connection closed" },
              };
            }
            const id = nextId;
            nextId += 1;
            // A real timer, because a handler that sleeps in a test sleeps for real.
            let timer: ReturnType<typeof setTimeout> | undefined;
            const late = new Promise<null>((resolve) => {
              timer = setTimeout(() => resolve(null), timeoutMs);
            });
            const response: RpcResponse | null = await Promise.race([
              handlers.onRequest(
                { jsonrpc: JSONRPC_VERSION, id, method, params },
                connection,
              ),
              late,
            ]);
            clearTimeout(timer);
            if (response === null) {
              return {
                ok: false,
                error: {
                  kind: "timeout",
                  message: `no answer to ${method} in ${timeoutMs} ms`,
                },
              };
            }
            return { ok: true, value: response };
          },
          close: () => {
            if (closed) return;
            closed = true;
            handlers.onClose(connection);
          },
        },
      });
    },
  };
}
