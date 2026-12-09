import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { PreToolUseHook } from "./preToolUse.hook.ts";

test("the PreToolUse hook is declared for its event with a short timeout", () => {
  const [descriptor] = createRegistry([], [PreToolUseHook]).hooks;

  expect(descriptor?.event).toBe("PreToolUse");
  expect(descriptor?.timeoutSeconds).toBeLessThanOrEqual(10);
});
