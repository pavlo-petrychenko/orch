import { expect, test } from "bun:test";

import { formatRegister, registerArgs } from "./register.formatter.ts";

test("register takes an optional --name and --terminal", () => {
  expect(registerArgs([])).toEqual({ ok: true, value: { name: null, terminal: null } });
  expect(registerArgs(["--name", "billing", "--terminal", "t1"])).toEqual({
    ok: true,
    value: { name: "billing", terminal: "t1" },
  });
  expect(
    formatRegister({
      orchestratorId: "or-1",
      name: "billing",
      terminal: "t1",
      again: true,
    }),
  ).toEqual(["registered again orchestrator billing (or-1) in t1"]);
});
