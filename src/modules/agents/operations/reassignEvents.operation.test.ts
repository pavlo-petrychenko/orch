import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { ReassignEventsOperation } from "./reassignEvents.operation.ts";

test("reassign-events is an admin CLI command and an RPC method for a person, not an MCP tool", () => {
  const [descriptor] = createRegistry([ReassignEventsOperation], []).operations;

  expect(descriptor?.name).toBe("agents.reassignEvents");
  expect(descriptor?.surfaces).toEqual(["cli", "rpc"]);
  expect(descriptor?.scopes).toEqual(["person"]);
  expect(descriptor?.cli?.path).toEqual(["admin", "reassign-events"]);
});
