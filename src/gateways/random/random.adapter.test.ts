import { expect, test } from "bun:test";

import { RandomAdapter } from "./random.adapter.ts";

test("uuid gives a different version 4 UUID each call", () => {
  const random = new RandomAdapter();
  const first = random.uuid();

  expect(first).toMatch(
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
  );
  expect(random.uuid()).not.toBe(first);
});
