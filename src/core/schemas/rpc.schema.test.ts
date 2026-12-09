import { expect, test } from "bun:test";

import { RpcRequestSchema, RpcResponseSchema } from "./rpc.schema.ts";

const REQUEST = { jsonrpc: "2.0", id: 1, method: "meta.ping", params: {} };

test("a request needs the 2.0 marker, an id, a method and params", () => {
  expect(RpcRequestSchema.safeParse(REQUEST).success).toBe(true);
  expect(RpcRequestSchema.safeParse({ ...REQUEST, id: "a" }).success).toBe(true);
  expect(RpcRequestSchema.safeParse({ ...REQUEST, jsonrpc: "1.0" }).success).toBe(false);
  expect(RpcRequestSchema.safeParse({ ...REQUEST, method: "" }).success).toBe(false);
  expect(RpcRequestSchema.safeParse({ ...REQUEST, id: 1.5 }).success).toBe(false);
});

test("a response is a result or an error, and an error may carry a null id", () => {
  const result = { jsonrpc: "2.0", id: 1, result: { ok: true } };
  const failure = { jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse" } };

  expect(RpcResponseSchema.safeParse(result).success).toBe(true);
  expect(RpcResponseSchema.safeParse(failure).success).toBe(true);
  expect(RpcResponseSchema.safeParse({ jsonrpc: "2.0", id: 1 }).success).toBe(false);
});
