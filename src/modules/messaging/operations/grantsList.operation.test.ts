import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { GrantsListOperation } from "./grantsList.operation.ts";

test("grants_list is declared for all three surfaces", () => {
  const [descriptor] = createRegistry([GrantsListOperation], []).operations;

  expect(descriptor?.surfaces).toEqual(["cli", "rpc", "mcp"]);
  expect(descriptor?.mcp?.toolName).toBe("orch_grants_list");
  expect(descriptor?.cli?.path).toEqual(["grants"]);
  expect(descriptor?.cli?.flags.map((flag) => flag.name)).toEqual(["--agent"]);
});

test("the CLI takes an optional agent", () => {
  const [descriptor] = createRegistry([GrantsListOperation], []).operations;

  expect(descriptor?.cli?.parseArgs([])).toEqual({ ok: true, value: {} });
  expect(descriptor?.cli?.parseArgs(["--agent", "lane"])).toEqual({
    ok: true,
    value: { agent: "lane" },
  });
});
