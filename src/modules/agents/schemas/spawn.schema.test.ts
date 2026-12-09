import { expect, test } from "bun:test";

import { SpawnInputSchema } from "./spawn.schema.ts";

const BASE = { name: "lane", repo: "/r", branch: "b" };

test("a spawn needs exactly one of brief and briefFile, and a name fit for a folder", () => {
  expect(SpawnInputSchema.safeParse({ ...BASE, brief: "go" }).success).toBe(true);
  expect(SpawnInputSchema.safeParse({ ...BASE, briefFile: "/f" }).success).toBe(true);
  expect(SpawnInputSchema.safeParse(BASE).success).toBe(false);
  expect(
    SpawnInputSchema.safeParse({ ...BASE, brief: "go", briefFile: "/f" }).success,
  ).toBe(false);
  expect(SpawnInputSchema.safeParse({ ...BASE, name: "../x", brief: "go" }).success).toBe(
    false,
  );
});
