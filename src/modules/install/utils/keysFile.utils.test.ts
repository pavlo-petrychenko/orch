import { expect, test } from "bun:test";

import { UI_KEYS } from "@/modules/install/constants/uiInstall.constants.ts";

import { keysText, withKeys, withoutKeys } from "./keysFile.utils.ts";

const USER_KEYS = {
  global: { "cmd-q": "app.quit" },
  "layout:main-flat": { "cmd-w": "viewbar.close" },
};

test("orch's keys are added beside the user's, and taken out again to the same object", () => {
  const added = withKeys(USER_KEYS, UI_KEYS);

  expect(added).toEqual({
    ok: true,
    value: {
      keys: {
        global: { "cmd-q": "app.quit", "cmd-shift-o": "mod.open:orch" },
        "layout:main-flat": { "cmd-w": "viewbar.close" },
        "layout:orch": { "cmd-e": "orch.triage" },
      },
      added: UI_KEYS,
    },
  });
  if (!added.ok) return;
  expect(withoutKeys(added.value.keys, added.value.added)).toEqual(USER_KEYS);
});

test("a key the user already uses is a clash; one bound to the same action is not added twice", () => {
  const taken = withKeys({ global: { "cmd-shift-o": "pane.split:right" } }, UI_KEYS);
  const same = withKeys({ global: { "cmd-shift-o": "mod.open:orch" } }, UI_KEYS);

  expect(taken).toEqual({
    ok: false,
    error: 'cmd-shift-o in "global" is already "pane.split:right"',
  });
  expect(same.ok && same.value.added.map((key) => key.key)).toEqual(["cmd-e"]);
});

test("a key the user rebound since install stays theirs", () => {
  const rebound = { global: { "cmd-shift-o": "tab.new" } };

  expect(withoutKeys(rebound, UI_KEYS)).toEqual(rebound);
  expect(keysText({})).toBe("{}\n");
});
