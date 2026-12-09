import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { ReleaseOperation } from "./release.operation.ts";

test("the release operation is declared and builds into a registry", () => {
  const [descriptor] = createRegistry([ReleaseOperation], []).operations;

  expect(descriptor?.name.startsWith("agents.")).toBe(true);
  expect(descriptor?.surfaces.includes("rpc")).toBe(true);
});

test("release is also an MCP tool for the orchestrator, and its description says when it beats agent_close", () => {
  const [descriptor] = createRegistry([ReleaseOperation], []).operations;

  expect(descriptor?.surfaces).toEqual(["cli", "rpc", "mcp"]);
  expect(descriptor?.mcp?.toolName).toBe("agent_release");
  expect(descriptor?.mcp?.description).toContain("terminal is already gone");
  expect(descriptor?.mcp?.description).toContain("the user took over");
  expect(descriptor?.mcp?.description).toContain("agent_close");
});

test("the MCP tool and the CLI command are the same use case", () => {
  const [descriptor] = createRegistry([ReleaseOperation], []).operations;

  expect(descriptor?.cli?.path).toEqual(["release"]);
  expect(descriptor?.name).toBe("agents.release");
});
