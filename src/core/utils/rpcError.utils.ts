import { ERROR_CODES } from "@/core/constants/protocol.constants.ts";
import { ERROR_CODE_TO_RPC, JSONRPC_VERSION } from "@/core/constants/rpc.constants.ts";
import type { RpcFailure } from "@/core/schemas/rpc.schema.ts";
import type { RpcId } from "@/core/schemas/rpc.schema.ts";
import type { ErrorCode, OperationError } from "@/core/types/operation.typedefs.ts";

/** An `OperationError` as the JSON-RPC error response that carries it. */
export function toRpcFailure(id: RpcId | null, error: OperationError): RpcFailure {
  return {
    jsonrpc: JSONRPC_VERSION,
    id,
    error: { code: ERROR_CODE_TO_RPC[error.code], message: error.message },
  };
}

/** The reverse: an unknown number is `internal`, since the daemon is not obliged to
 * stay inside this table. */
export function fromRpcCode(rpcCode: number): ErrorCode {
  return ERROR_CODES.find((code) => ERROR_CODE_TO_RPC[code] === rpcCode) ?? "internal";
}
