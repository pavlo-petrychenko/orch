import { expect, test } from "bun:test";

import { GrantRecordInputSchema, GrantsListInputSchema } from "./grant.schema.ts";

test("a grant needs an agent and the words; scope and until are optional", () => {
  expect(
    GrantRecordInputSchema.safeParse({ agent: "lane", what: "deploy" }).success,
  ).toBe(true);
  expect(
    GrantRecordInputSchema.safeParse({
      agent: "lane",
      what: "x",
      scope: "api",
      until: "4h",
    }).success,
  ).toBe(true);
  expect(GrantRecordInputSchema.safeParse({ agent: "lane" }).success).toBe(false);
  expect(
    GrantRecordInputSchema.safeParse({ agent: "lane", what: "x", extra: 1 }).success,
  ).toBe(false);
});

test("the list filter is one optional agent", () => {
  expect(GrantsListInputSchema.safeParse({}).success).toBe(true);
  expect(GrantsListInputSchema.safeParse({ agent: "lane" }).success).toBe(true);
  expect(GrantsListInputSchema.safeParse({ agent: "" }).success).toBe(false);
});
