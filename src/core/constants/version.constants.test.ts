import { expect, test } from "bun:test";

import packageManifest from "../../../package.json" with { type: "json" };
import { ORCH_VERSION } from "./version.constants.ts";

test("the reported version matches package.json", () => {
  expect(ORCH_VERSION).toBe(packageManifest.version);
});
