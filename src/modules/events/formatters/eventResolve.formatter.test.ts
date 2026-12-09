import { expect, test } from "bun:test";

import { eventResolveArgs, formatEventResolve } from "./eventResolve.formatter.ts";

test("resolve takes an event and the rest of the line as the reason", () => {
  expect(eventResolveArgs(["ev_1"])).toEqual({ ok: true, value: { id: "ev_1" } });
  expect(eventResolveArgs(["ev_1", "done", "by", "hand"])).toEqual({
    ok: true,
    value: { id: "ev_1", reason: "done by hand" },
  });
  expect(eventResolveArgs([])).toEqual({
    ok: false,
    error: { message: "usage: orch resolve <event> [reason]" },
  });
});

test("golden: the resolved line names who and why", () => {
  expect(
    formatEventResolve({
      id: "ev_1",
      state: "resolved",
      by: "person",
      reason: "done by hand",
    }),
  ).toEqual(["ev_1 resolved by person: done by hand"]);
});
