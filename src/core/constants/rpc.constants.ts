export const JSONRPC_VERSION = "2.0";

export const RPC_PARSE_ERROR = -32700;
export const RPC_INVALID_REQUEST = -32600;
export const RPC_METHOD_NOT_FOUND = -32601;
export const RPC_INVALID_PARAMS = -32602;
export const RPC_INTERNAL_ERROR = -32603;
/** Application errors live in the JSON-RPC "server error" range. */
export const RPC_FORBIDDEN = -32001;
export const RPC_HELLO_REQUIRED = -32002;
export const RPC_PROTOCOL_MISMATCH = -32003;
export const RPC_CONFLICT = -32004;
export const RPC_UNAVAILABLE = -32005;

/** An `OperationError` code and its JSON-RPC number, in both directions. */
export const ERROR_CODE_TO_RPC = {
  invalid_input: RPC_INVALID_PARAMS,
  forbidden: RPC_FORBIDDEN,
  not_found: RPC_METHOD_NOT_FOUND,
  conflict: RPC_CONFLICT,
  unavailable: RPC_UNAVAILABLE,
  protocol_mismatch: RPC_PROTOCOL_MISMATCH,
  internal: RPC_INTERNAL_ERROR,
} as const;

/** macOS limits a unix socket path to 104 bytes, Linux to 108. */
export const SOCKET_PATH_MAX_BYTES = 100;
