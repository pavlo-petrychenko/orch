import { expect, test } from "bun:test";

import { LockAcquireInputSchema, LockReleaseInputSchema } from "./lock.schema.ts";

const OK = { name: "prod", reason: "deploy", ttl: "30m" };

test("acquire needs a name, a reason and a ttl", () => {
  expect(LockAcquireInputSchema.safeParse(OK).success).toBe(true);
  expect(
    LockAcquireInputSchema.safeParse({ name: "prod", reason: "deploy" }).success,
  ).toBe(false);
  expect(LockAcquireInputSchema.safeParse({ ...OK, reason: "" }).success).toBe(false);
  expect(
    LockAcquireInputSchema.safeParse({ ...OK, reason: "x".repeat(201) }).success,
  ).toBe(false);
});

test("a name is a short label: no slash, no spaces, not empty", () => {
  for (const name of ["prod", "deploy-stage", "db.migrate_1"]) {
    expect(LockReleaseInputSchema.safeParse({ name }).success).toBe(true);
  }
  for (const name of ["", "a/b", "a b", "-x", "x".repeat(65)]) {
    expect(LockReleaseInputSchema.safeParse({ name }).success).toBe(false);
  }
});
