import { expect, test } from "bun:test";

import { formatUiInstall, uiInstallArgs } from "./uiInstall.formatter.ts";

test("the flags map to the input and the changes print one per line", () => {
  expect(uiInstallArgs(["--herdr-home", "/h", "--remove"])).toEqual({
    ok: true,
    value: { herdrHome: "/h", binary: null, remove: true },
  });
  expect(
    formatUiInstall({ action: "removed", herdrHome: "/h", changes: ["a", "b"] }),
  ).toEqual(["removed in /h:", "  a", "  b"]);
});
