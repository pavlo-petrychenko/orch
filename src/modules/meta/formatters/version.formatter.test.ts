import { expect, test } from "bun:test";

import { formatVersion } from "./version.formatter.ts";

test("prints the version and the protocol", () => {
  expect(formatVersion({ version: "0.1.0", protocol: 1 })).toEqual([
    "orch 0.1.0 (protocol 1)",
  ]);
});
