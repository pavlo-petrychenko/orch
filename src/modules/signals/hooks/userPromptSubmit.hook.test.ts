import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { UserPromptSubmitHook } from "./userPromptSubmit.hook.ts";

test("the UserPromptSubmit hook is declared for its event with a short timeout", () => {
  const [descriptor] = createRegistry([], [UserPromptSubmitHook]).hooks;

  expect(descriptor?.event).toBe("UserPromptSubmit");
  expect(descriptor?.timeoutSeconds).toBeLessThanOrEqual(10);
});
