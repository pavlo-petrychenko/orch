import { PROTOCOL_VERSION } from "@/core/constants/protocol.constants.ts";
import type { CLIENT_KINDS } from "@/core/constants/protocol.constants.ts";
import { ORCH_VERSION } from "@/core/constants/version.constants.ts";
import type { RpcResponse } from "@/core/schemas/rpc.schema.ts";
import type { JsonValue } from "@/core/types/json.typedefs.ts";
import type { CallerScope, ErrorCode } from "@/core/types/operation.typedefs.ts";
import type { OrchPaths } from "@/core/types/paths.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { fromRpcCode } from "@/core/utils/rpcError.utils.ts";
import type { RpcSocket } from "@/gateways/rpcSocket/rpcSocket.typedefs.ts";

export type ClientIdentity = {
  readonly client: (typeof CLIENT_KINDS)[number];
  readonly scope: CallerScope;
  readonly terminalId: string | null;
};

/** `daemon_down` means nothing answered on the socket; `rpc` means the daemon answered
 * with an error, whose `code` says which. */
export type ClientError =
  | { readonly kind: "daemon_down"; readonly message: string }
  | { readonly kind: "rpc"; readonly code: ErrorCode; readonly message: string };

/** One short-lived exchange with the daemon: connect, `hello`, one call, close. A fresh
 * connection per call keeps a long-lived client (the MCP server) working across daemon
 * restarts. */
export class OrchRpcClient {
  constructor(
    private readonly rpcSocket: RpcSocket,
    private readonly paths: OrchPaths,
    private readonly identity: ClientIdentity,
  ) {}

  async call(
    method: string,
    params: JsonValue,
    timeoutMs: number,
  ): Promise<Result<JsonValue, ClientError>> {
    const connected = await this.rpcSocket.connect(this.paths.socket, timeoutMs);
    if (!connected.ok) return { ok: false, error: this.down(connected.error.message) };
    const connection = connected.value;
    try {
      // Both lines go out at once: the daemon answers a connection's calls in order,
      // so `hello` is done before the call runs, and a hook pays one round trip.
      const [hello, answer] = await Promise.all([
        connection.call(
          "hello",
          {
            protocol: PROTOCOL_VERSION,
            client: this.identity.client,
            scope: this.identity.scope,
            terminalId: this.identity.terminalId,
            version: ORCH_VERSION,
          },
          timeoutMs,
        ),
        connection.call(method, params, timeoutMs),
      ]);
      if (!hello.ok) return { ok: false, error: this.down(hello.error.message) };
      const greeted = this.unwrap(hello.value);
      if (!greeted.ok) return greeted;
      if (!answer.ok) return { ok: false, error: this.down(answer.error.message) };
      return this.unwrap(answer.value);
    } finally {
      connection.close();
    }
  }

  private down(reason: string): ClientError {
    return {
      kind: "daemon_down",
      message: `orch daemon is not answering at ${this.paths.socket} (${reason}); start it with: orch daemon run`,
    };
  }

  private unwrap(response: RpcResponse): Result<JsonValue, ClientError> {
    if ("error" in response) {
      return {
        ok: false,
        error: {
          kind: "rpc",
          code: fromRpcCode(response.error.code),
          message: response.error.message,
        },
      };
    }
    return { ok: true, value: response.result };
  }
}
