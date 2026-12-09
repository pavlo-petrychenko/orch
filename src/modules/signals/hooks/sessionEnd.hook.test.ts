import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { SessionEndHook } from "./sessionEnd.hook.ts";

test("the SessionEnd hook is declared for its event with a short timeout", () => {
  const [descriptor] = createRegistry([], [SessionEndHook]).hooks;

  expect(descriptor?.event).toBe("SessionEnd");
  expect(descriptor?.timeoutSeconds).toBeLessThanOrEqual(10);
});
