import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { RenderDiagramOperation } from "./renderDiagram.operation.ts";

test("render_diagram is an MCP tool and reaches the daemon over rpc", () => {
  const [descriptor] = createRegistry([RenderDiagramOperation], []).operations;

  expect(descriptor?.name).toBe("images.render_diagram");
  expect(descriptor?.mcp?.toolName).toBe("orch_render_diagram");
  expect(descriptor?.cli).toBeNull();
  expect(descriptor?.surfaces).toEqual(["rpc", "mcp"]);
});
