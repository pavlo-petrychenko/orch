import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { ExpectOperation } from "./expect.operation.ts";

test("the expect operation is declared and builds into a registry", () => {
  const [descriptor] = createRegistry([ExpectOperation], []).operations;

  expect(descriptor?.name.startsWith("agents.")).toBe(true);
  expect(descriptor?.surfaces.includes("rpc")).toBe(true);
});

test("expect is also a CLI command, so a session with no orch tools can wait on something", () => {
  const [descriptor] = createRegistry([ExpectOperation], []).operations;

  expect(descriptor?.cli?.path).toEqual(["expect"]);
  expect(descriptor?.cli?.parseArgs(["--what", "CI", "--by", "40m"])).toEqual({
    ok: true,
    value: { what: "CI", by: "40m" },
  });
  expect(descriptor?.mcp?.toolName).toBe("orch_expect");
});
