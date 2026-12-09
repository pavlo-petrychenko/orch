import { z } from "zod";

import { JSONRPC_VERSION } from "@/core/constants/rpc.constants.ts";

import { JsonValueSchema } from "./json.schema.ts";

const RpcIdSchema = z.union([z.string(), z.number().int()]);

/** One JSON-RPC 2.0 request, one per line on the socket. `params` is always
 * present: every orch method takes one JSON value. */
export const RpcRequestSchema = z.object({
  jsonrpc: z.literal(JSONRPC_VERSION),
  id: RpcIdSchema,
  method: z.string().min(1),
  params: JsonValueSchema,
});

const RpcErrorBodySchema = z.object({
  code: z.number().int(),
  message: z.string(),
  data: JsonValueSchema.optional(),
});

export const RpcSuccessSchema = z.object({
  jsonrpc: z.literal(JSONRPC_VERSION),
  id: RpcIdSchema,
  result: JsonValueSchema,
});

export const RpcFailureSchema = z.object({
  jsonrpc: z.literal(JSONRPC_VERSION),
  id: RpcIdSchema.nullable(),
  error: RpcErrorBodySchema,
});

export const RpcResponseSchema = z.union([RpcSuccessSchema, RpcFailureSchema]);

export type RpcId = z.infer<typeof RpcIdSchema>;
export type RpcRequest = z.infer<typeof RpcRequestSchema>;
export type RpcSuccess = z.infer<typeof RpcSuccessSchema>;
export type RpcFailure = z.infer<typeof RpcFailureSchema>;
export type RpcResponse = z.infer<typeof RpcResponseSchema>;
