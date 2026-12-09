import { expect, test } from "bun:test";

import { PermissionAnswerInputSchema } from "./permissionAnswer.schema.ts";

test("allow and deny are the only decisions; --always and a reason are optional", () => {
  expect(
    PermissionAnswerInputSchema.safeParse({ id: "e", decision: "allow" }).success,
  ).toBe(true);
  expect(
    PermissionAnswerInputSchema.safeParse({ id: "e", decision: "allow", always: true })
      .success,
  ).toBe(true);
  expect(
    PermissionAnswerInputSchema.safeParse({ id: "e", decision: "deny", reason: "no" })
      .success,
  ).toBe(true);
  expect(
    PermissionAnswerInputSchema.safeParse({ id: "e", decision: "maybe" }).success,
  ).toBe(false);
});
