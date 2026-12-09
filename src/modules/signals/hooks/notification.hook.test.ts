import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { NotificationHook } from "./notification.hook.ts";

test("the Notification hook is declared for its event with a short timeout", () => {
  const [descriptor] = createRegistry([], [NotificationHook]).hooks;

  expect(descriptor?.event).toBe("Notification");
  expect(descriptor?.timeoutSeconds).toBeLessThanOrEqual(10);
});
