import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { EventWaitOperation } from "./eventWait.operation.ts";

test("events.wait is declared once and builds into a registry", () => {
  const [descriptor] = createRegistry([EventWaitOperation], []).operations;

  expect(descriptor?.name).toBe("events.wait");
  expect(descriptor?.surfaces).toEqual(["cli", "rpc", "mcp"]);
  expect(descriptor?.mcp?.toolName).toBe("orch_event_wait");
  expect(descriptor?.mcp?.longRunning).toBe(true);
});

test("event-wait is also a CLI command that blocks, so it gets the long call timeout", () => {
  const [descriptor] = createRegistry([EventWaitOperation], []).operations;

  expect(descriptor?.cli?.path).toEqual(["event-wait"]);
  expect(descriptor?.cli?.longRunning).toBe(true);
  expect(descriptor?.cli?.parseArgs(["ev-3", "--timeout", "90"])).toEqual({
    ok: true,
    value: { id: "ev-3", timeout: 90 },
  });
});
