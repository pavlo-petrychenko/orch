import { Service } from "@/core/base/service.base.ts";
import { RPC_HELLO_REQUIRED, JSONRPC_VERSION } from "@/core/constants/rpc.constants.ts";
import type { RpcRequest, RpcResponse } from "@/core/schemas/rpc.schema.ts";
import type { CallerIdentity } from "@/core/types/context.typedefs.ts";
import type { CallerScope, OperationError } from "@/core/types/operation.typedefs.ts";
import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { toRpcFailure } from "@/core/utils/rpcError.utils.ts";
import { describeIssues } from "@/core/utils/zod.utils.ts";
import type {
  ConnectionId,
  RpcHandlers,
  RpcServerHandle,
} from "@/gateways/rpcSocket/rpcSocket.typedefs.ts";
import { OwnershipService } from "@/modules/agents/index.ts";
import { HelloInputSchema } from "@/modules/daemon/schemas/hello.schema.ts";

const HELLO_METHOD = "hello";

/** Serves the daemon's operations over the socket. A connection must say `hello`
 * first; that fixes the terminal every later call on it runs under. The scope comes
 * from who owns that terminal, never from what the client declares: a client sets a
 * terminal whenever `HC_TERMINAL_ID` is, which a person's own Claude session has too. */
export class RpcServerService extends Service {
  private readonly sessions = new Map<ConnectionId, CallerIdentity>();
  private readonly ownership = this.makeShared(OwnershipService);
  private afterCall: () => void = () => undefined;

  private readonly handlers: RpcHandlers = {
    onRequest: (request, connection) => this.dispatch(request, connection),
    onClose: (connection) => void this.sessions.delete(connection),
  };

  /** Runs after every successful call, so the daemon loop can look at what the call
   * scheduled instead of sleeping through it. */
  onAfterCall(listener: () => void): this {
    this.afterCall = listener;
    return this;
  }

  async start(socketPath: AbsPath): Promise<Result<RpcServerHandle, OperationError>> {
    const served = await this.gateways.rpcSocket.serve(socketPath, this.handlers);
    if (served.ok) return served;
    return {
      ok: false,
      error: {
        code: "unavailable",
        message: `cannot listen on ${socketPath}: ${served.error.message}`,
      },
    };
  }

  private async dispatch(
    request: RpcRequest,
    connection: ConnectionId,
  ): Promise<RpcResponse> {
    if (request.method === HELLO_METHOD) return this.hello(request, connection);

    const caller = this.sessions.get(connection);
    if (caller === undefined) {
      return {
        jsonrpc: JSONRPC_VERSION,
        id: request.id,
        error: { code: RPC_HELLO_REQUIRED, message: "send hello before any other call" },
      };
    }
    return this.invoke(request, caller);
  }

  private async hello(
    request: RpcRequest,
    connection: ConnectionId,
  ): Promise<RpcResponse> {
    const params = HelloInputSchema.safeParse(request.params);
    if (!params.success) {
      return toRpcFailure(request.id, {
        code: "invalid_input",
        message: describeIssues(params.error),
      });
    }
    const caller: CallerIdentity = {
      scope: this.scopeOf(params.data.terminalId),
      terminalId: params.data.terminalId,
    };
    const response = await this.invoke(request, caller);
    if ("result" in response) this.sessions.set(connection, caller);
    return response;
  }

  /** An unowned terminal is the person, an orchestrator's is the orchestrator, a
   * managed agent's is the agent. */
  private scopeOf(terminalId: string | null): CallerScope {
    const owner = terminalId === null ? null : this.ownership.ownerOf(terminalId);
    return owner === null ? "person" : owner.role;
  }

  private async invoke(
    request: RpcRequest,
    caller: CallerIdentity,
  ): Promise<RpcResponse> {
    const result = await this.ctx.registry.invokeOperation(
      { ...this.ctx, caller },
      {
        name: request.method,
        input: request.params,
        caller: caller.scope,
        surface: "rpc",
      },
    );
    if (!result.ok) {
      this.gateways.logger.debug(`rpc ${request.method} failed: ${result.error.code}`);
      return toRpcFailure(request.id, result.error);
    }
    this.afterCall();
    return { jsonrpc: JSONRPC_VERSION, id: request.id, result: result.value };
  }
}
