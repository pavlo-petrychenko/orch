import { expect, test } from "bun:test";

import { formatInstall, installArgs } from "./install.formatter.ts";

test("install flags map to the input; the output is one line per file", () => {
  expect(installArgs(["--settings-file", "/s.json", "--remove"])).toEqual({
    ok: true,
    value: {
      settingsFile: "/s.json",
      mcpFile: null,
      binary: null,
      launchd: false,
      launchdDir: null,
      remove: true,
    },
  });
  expect(
    installArgs([
      "--launchd",
      "--launchd-dir",
      "/d",
      "--binary",
      "/b",
      "--mcp-file",
      "/m",
    ]),
  ).toEqual({
    ok: true,
    value: {
      settingsFile: null,
      mcpFile: "/m",
      binary: "/b",
      launchd: true,
      launchdDir: "/d",
      remove: false,
    },
  });
  expect(
    formatInstall({ action: "removed", changes: ["/s.json: restored as it was"] }),
  ).toEqual(["removed:", "  /s.json: restored as it was"]);
});
