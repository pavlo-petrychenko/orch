import { expect, test } from "bun:test";

import { formatUiToggle, uiToggleArgs } from "./uiToggle.formatter.ts";

test("toggle takes only --herdr-home and says where it switched", () => {
  expect(uiToggleArgs([])).toEqual({ ok: true, value: { herdrHome: null } });
  expect(uiToggleArgs(["--herdr-home"]).ok).toBe(false);
  expect(formatUiToggle({ herdrHome: "/h" })).toEqual(["toggled the orch layout in /h"]);
});
