import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { PermissionRequestHook } from "./permissionRequest.hook.ts";

test("the PermissionRequest hook outlives the longest permission wait the config allows", () => {
  const [descriptor] = createRegistry([], [PermissionRequestHook]).hooks;

  expect(descriptor?.event).toBe("PermissionRequest");
  expect(descriptor?.timeoutSeconds).toBeGreaterThan(3000);
});
