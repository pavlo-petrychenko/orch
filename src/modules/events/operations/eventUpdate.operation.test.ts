import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { EventUpdateOperation } from "./eventUpdate.operation.ts";

test("events.update is declared once and builds into a registry", () => {
  const [descriptor] = createRegistry([EventUpdateOperation], []).operations;

  expect(descriptor?.name).toBe("events.update");
  expect(descriptor?.surfaces).toEqual(["rpc", "mcp"]);
  expect(descriptor?.mcp?.toolName).toBe("orch_event_update");
});
