import { expect, test } from "bun:test";

import { runApp } from "./app.runtime.ts";

test("the app runtime is the entry for every mode but hook", () => {
  // Its modes run end to end, as real processes, in main.test.ts.
  expect(runApp).toBeFunction();
});
