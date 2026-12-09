import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { EventResolveOperation } from "./eventResolve.operation.ts";

test("events.resolve is declared once and builds into a registry", () => {
  const [descriptor] = createRegistry([EventResolveOperation], []).operations;

  expect(descriptor?.name).toBe("events.resolve");
  expect(descriptor?.surfaces).toEqual(["cli", "rpc", "mcp"]);
  expect(descriptor?.mcp?.toolName).toBe("orch_event_resolve");
  expect(descriptor?.cli?.path).toEqual(["resolve"]);
});

test("event-resolve is the same command under the name typed text uses", () => {
  const [descriptor] = createRegistry([EventResolveOperation], []).operations;

  expect(descriptor?.cli?.aliases).toEqual([["event-resolve"]]);
  expect(descriptor?.cli?.parseArgs(["ev-3", "solved", "it", "myself"])).toEqual({
    ok: true,
    value: { id: "ev-3", reason: "solved it myself" },
  });
});
