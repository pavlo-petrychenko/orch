import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { EventListOperation } from "./eventList.operation.ts";

test("events.list is declared once and builds into a registry", () => {
  const [descriptor] = createRegistry([EventListOperation], []).operations;

  expect(descriptor?.name).toBe("events.list");
  expect(descriptor?.surfaces).toEqual(["cli", "rpc", "mcp"]);
  expect(descriptor?.mcp?.toolName).toBe("orch_event_list");
  expect(descriptor?.cli?.path).toEqual(["queue"]);
  expect(descriptor?.cli?.flags.map((flag) => flag.name)).toEqual([
    "--orchestrator",
    "--all",
  ]);
});
