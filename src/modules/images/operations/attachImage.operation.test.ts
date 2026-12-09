import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { AttachImageOperation } from "./attachImage.operation.ts";

test("attach_image is an MCP tool and reaches the daemon over rpc", () => {
  const [descriptor] = createRegistry([AttachImageOperation], []).operations;

  expect(descriptor?.name).toBe("images.attach_image");
  expect(descriptor?.mcp?.toolName).toBe("orch_attach_image");
  expect(descriptor?.surfaces).toEqual(["rpc", "mcp"]);
});
