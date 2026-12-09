import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { StopHook } from "./stop.hook.ts";

test("the Stop hook is declared for its event with a short timeout", () => {
  const [descriptor] = createRegistry([], [StopHook]).hooks;

  expect(descriptor?.event).toBe("Stop");
  expect(descriptor?.timeoutSeconds).toBeLessThanOrEqual(10);
});
