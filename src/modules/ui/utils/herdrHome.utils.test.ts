import { expect, test } from "bun:test";

import { abs } from "@/testing/fixtures/paths.fixture.ts";

import { herdrHomeOf } from "./herdrHome.utils.ts";

const HOME = abs("/Users/p");
const env = (values: Record<string, string>) => (name: string) => values[name];

test("the flag wins, then HERDR_APP_HOME, then Herdr's default home", () => {
  const set = env({ HERDR_APP_HOME: "/tmp/hh" });

  expect(String(herdrHomeOf("~/h2", set, HOME))).toBe("/Users/p/h2");
  expect(String(herdrHomeOf(null, set, HOME))).toBe("/tmp/hh");
  expect(String(herdrHomeOf(null, env({}), HOME))).toBe("/Users/p/.config/herdr-app");
});

test("a relative path is not a Herdr home", () => {
  expect(herdrHomeOf("rel/dir", env({}), HOME)).toBeNull();
});
