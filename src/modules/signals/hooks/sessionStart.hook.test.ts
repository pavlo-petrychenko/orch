import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { SessionStartHook } from "./sessionStart.hook.ts";

test("the SessionStart hook is declared for its event with a short timeout", () => {
  const [descriptor] = createRegistry([], [SessionStartHook]).hooks;

  expect(descriptor?.event).toBe("SessionStart");
  expect(descriptor?.timeoutSeconds).toBeLessThanOrEqual(10);
});
