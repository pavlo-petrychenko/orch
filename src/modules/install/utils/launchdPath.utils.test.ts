import { expect, test } from "bun:test";

import { launchdPath } from "./launchdPath.utils.ts";

test("the shell PATH keeps its order, tool folders and system folders follow once", () => {
  expect(
    launchdPath("/a/bin:/usr/bin:/b/bin", [
      "/h/.local/bin/herdr-app",
      "/a/bin/claude",
      null,
    ]),
  ).toBe("/a/bin:/usr/bin:/b/bin:/h/.local/bin:/bin:/usr/sbin:/sbin");
});

test("without a shell PATH the tool folders and system folders remain", () => {
  expect(launchdPath(undefined, ["/h/.local/bin/hc"])).toBe(
    "/h/.local/bin:/usr/bin:/bin:/usr/sbin:/sbin",
  );
});
