import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { SubagentStartHook } from "./subagentStart.hook.ts";

test("the SubagentStart hook is declared for its event with a short timeout", () => {
  const [descriptor] = createRegistry([], [SubagentStartHook]).hooks;

  expect(descriptor?.event).toBe("SubagentStart");
  expect(descriptor?.timeoutSeconds).toBeLessThanOrEqual(10);
});
