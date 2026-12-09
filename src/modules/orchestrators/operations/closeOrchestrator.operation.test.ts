import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { CloseOrchestratorOperation } from "./closeOrchestrator.operation.ts";

test("close-orchestrator is a person-only command with an MCP tool", () => {
  const [descriptor] = createRegistry([CloseOrchestratorOperation], []).operations;

  expect(descriptor?.name).toBe("orchestrators.close");
  expect(descriptor?.cli?.path).toEqual(["close-orchestrator"]);
  expect(descriptor?.scopes).toEqual(["person"]);
  expect(descriptor?.mcp?.toolName).toBe("orchestrator_close");
});
