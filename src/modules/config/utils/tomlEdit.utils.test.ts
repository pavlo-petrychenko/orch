import { expect, test } from "bun:test";

import { setTomlKey, tomlValue } from "./tomlEdit.utils.ts";

const FILE = `# orch settings
[telegram] # the bot
chat_id = 123456789 # me
  token_file = "~/.orch/telegram.token"

[wakes]
coalesce_s = 5
`;

test("values are written as TOML", () => {
  expect([tomlValue(3), tomlValue("09:00"), tomlValue([2, 4]), tomlValue(true)]).toEqual([
    "3",
    '"09:00"',
    "[ 2, 4 ]",
    "true",
  ]);
});

test("replaces a key in place, keeping comments, indentation and other sections", () => {
  expect(setTomlKey(FILE, "telegram", "token_file", "/x")).toBe(
    FILE.replace('  token_file = "~/.orch/telegram.token"', '  token_file = "/x"'),
  );
});

test("adds a key at the end of its section, or a new section at the end of the file", () => {
  expect(setTomlKey(FILE, "telegram", "max_pings", 1)).toContain(
    'token_file = "~/.orch/telegram.token"\nmax_pings = 1\n\n[wakes]',
  );
  expect(
    setTomlKey(FILE, "timers", "tick_s", 2).endsWith(
      "coalesce_s = 5\n\n[timers]\ntick_s = 2\n",
    ),
  ).toBe(true);
  expect(setTomlKey("", "timers", "tick_s", 2)).toBe("[timers]\ntick_s = 2\n");
});

test("null removes the key; removing from a missing section changes nothing", () => {
  expect(setTomlKey(FILE, "wakes", "coalesce_s", null)).toBe(
    FILE.replace("coalesce_s = 5\n", ""),
  );
  expect(setTomlKey(FILE, "timers", "tick_s", null)).toBe(FILE);
  expect(setTomlKey(FILE, "wakes", "nope", null)).toBe(FILE);
});
