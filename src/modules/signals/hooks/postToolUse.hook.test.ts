import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { PostToolUseHook } from "./postToolUse.hook.ts";

test("the PostToolUse hook is declared for its event with a short timeout", () => {
  const [descriptor] = createRegistry([], [PostToolUseHook]).hooks;

  expect(descriptor?.event).toBe("PostToolUse");
  expect(descriptor?.timeoutSeconds).toBeLessThanOrEqual(10);
});
