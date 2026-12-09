import { expect, test } from "bun:test";

import { newId } from "./ids.utils.ts";

test("an id is the prefix and the time in base 36, bumped past taken ones", () => {
  const taken = new Set(["ag-rs", "ag-rt"]);

  expect(newId("ag", 1000, () => false)).toBe("ag-rs");
  expect(newId("ag", 1000, (id) => taken.has(id))).toBe("ag-ru");
});
