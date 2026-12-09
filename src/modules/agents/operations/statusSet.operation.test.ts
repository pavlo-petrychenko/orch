import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { StatusSetOperation } from "./statusSet.operation.ts";

test("the statusSet operation is declared and builds into a registry", () => {
  const [descriptor] = createRegistry([StatusSetOperation], []).operations;

  expect(descriptor?.name.startsWith("agents.")).toBe(true);
  expect(descriptor?.surfaces.includes("rpc")).toBe(true);
});

test("status-set is also a CLI command, so a session with no orch tools can declare", () => {
  const [descriptor] = createRegistry([StatusSetOperation], []).operations;

  expect(descriptor?.cli?.path).toEqual(["status-set"]);
  expect(descriptor?.cli?.flags.map((flag) => flag.name)).toEqual(["--until", "--note"]);
  expect(descriptor?.cli?.parseArgs(["done", "--note", "PR is up"])).toEqual({
    ok: true,
    value: { state: "done", note: "PR is up" },
  });
  expect(descriptor?.mcp?.toolName).toBe("orch_status_set");
});
