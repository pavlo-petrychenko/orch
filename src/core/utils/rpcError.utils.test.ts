import { expect, test } from "bun:test";

import { ERROR_CODES } from "@/core/constants/protocol.constants.ts";

import { fromRpcCode, toRpcFailure } from "./rpcError.utils.ts";

test("every error code survives the round trip through its JSON-RPC number", () => {
  for (const code of ERROR_CODES) {
    const failure = toRpcFailure(1, { code, message: "x" });
    expect(fromRpcCode(failure.error.code)).toBe(code);
  }
});

test("a failure keeps the request id and the message", () => {
  expect(toRpcFailure("a", { code: "forbidden", message: "no" })).toEqual({
    jsonrpc: "2.0",
    id: "a",
    error: { code: -32001, message: "no" },
  });
});

test("a number outside the table is an internal error", () => {
  expect(fromRpcCode(-1)).toBe("internal");
});
