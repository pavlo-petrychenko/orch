import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { SubagentStopHook } from "./subagentStop.hook.ts";

test("the SubagentStop hook is declared for its event with a short timeout", () => {
  const [descriptor] = createRegistry([], [SubagentStopHook]).hooks;

  expect(descriptor?.event).toBe("SubagentStop");
  expect(descriptor?.timeoutSeconds).toBeLessThanOrEqual(10);
});
