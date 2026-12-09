import type { RpcRequest, RpcResponse } from "@/core/schemas/rpc.schema.ts";
import type { JsonValue } from "@/core/types/json.typedefs.ts";
import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";

export type ConnectionId = number;

/** What the server calls for each client. One request in, one response out, one JSON
 * message per line on the socket. `onClose` lets the owner drop per-connection state. */
export type RpcHandlers = {
  readonly onRequest: (
    request: RpcRequest,
    connection: ConnectionId,
  ) => Promise<RpcResponse>;
  readonly onClose: (connection: ConnectionId) => void;
};

export type RpcServerHandle = {
  readonly close: () => Promise<void>;
};

export type RpcTransportErrorKind = "unreachable" | "timeout" | "closed" | "protocol";

/** A failure of the socket itself, as opposed to an error the daemon returned. */
export type RpcTransportError = {
  readonly kind: RpcTransportErrorKind;
  readonly message: string;
};

export type RpcClient = {
  readonly call: (
    method: string,
    params: JsonValue,
    timeoutMs: number,
  ) => Promise<Result<RpcResponse, RpcTransportError>>;
  readonly close: () => void;
};

/** JSON-RPC 2.0 over a unix socket. `serve` removes nothing: a stale socket file is
 * the caller's to delete while it holds the daemon lock. */
export type RpcSocket = {
  readonly serve: (
    socketPath: AbsPath,
    handlers: RpcHandlers,
  ) => Promise<Result<RpcServerHandle, RpcTransportError>>;
  readonly connect: (
    socketPath: AbsPath,
    timeoutMs: number,
  ) => Promise<Result<RpcClient, RpcTransportError>>;
};
