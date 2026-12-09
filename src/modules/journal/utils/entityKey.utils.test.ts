import { expect, test } from "bun:test";

import { entityKey, parseEntityKey } from "./entityKey.utils.ts";

test("an entity key round-trips, and an unknown kind or empty id is null", () => {
  expect(parseEntityKey(entityKey("wake", "wk-1:x"))).toEqual({
    kind: "wake",
    id: "wk-1:x",
  });
  expect(["nope:1", "wake:", ":1", "wake"].map(parseEntityKey)).toEqual([
    null,
    null,
    null,
    null,
  ]);
});
