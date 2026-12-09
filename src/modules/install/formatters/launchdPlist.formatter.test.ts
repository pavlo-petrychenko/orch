import { expect, test } from "bun:test";

import { launchdPlist } from "./launchdPlist.formatter.ts";

test("the plist escapes its strings and keeps orchd alive", () => {
  const plist = launchdPlist({
    label: "dev.orch.orchd",
    programArguments: ["/a&b/orch", "daemon", "run"],
    orchHome: "/h/.orch",
    path: "/h/.local/bin:/usr/bin",
    logPath: "/h/.orch/launchd.log",
  });

  expect(plist).toStartWith('<?xml version="1.0" encoding="UTF-8"?>');
  expect(plist).toContain("<string>/a&amp;b/orch</string>");
  expect(plist).toContain("<key>RunAtLoad</key>\n  <true/>");
  expect(plist).toContain("<key>ORCH_HOME</key>\n    <string>/h/.orch</string>");
  expect(plist).toContain("<key>PATH</key>\n    <string>/h/.local/bin:/usr/bin</string>");
});
