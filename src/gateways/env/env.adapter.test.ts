import { expect, test } from "bun:test";

import { EnvAdapter } from "./env.adapter.ts";

const env = new EnvAdapter();

test("reads a variable of the running process, and a missing one is undefined", () => {
  expect(env.get("PATH")).toBe(process.env["PATH"]);
  expect(env.get("ORCH_SURELY_NOT_SET")).toBeUndefined();
});

test("home and cwd are absolute paths", () => {
  expect(env.home().startsWith("/")).toBe(true);
  expect<string>(env.cwd()).toBe(process.cwd());
});
