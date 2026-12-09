import { expect, test } from "bun:test";

import { formatStatusSet, statusSetArgs } from "./statusSet.formatter.ts";

test("status-set takes the state first, then --until and --note", () => {
  expect(statusSetArgs(["done", "--note", "PR is up"])).toEqual({
    ok: true,
    value: { state: "done", note: "PR is up" },
  });
  expect(statusSetArgs(["background", "--until", "45m", "--note", "tests"])).toEqual({
    ok: true,
    value: { state: "background", until: "45m", note: "tests" },
  });
  expect(statusSetArgs(["need_orchestrator"])).toEqual({
    ok: true,
    value: { state: "need_orchestrator", note: "" },
  });
});

test("a missing or unknown state is refused with the choices", () => {
  expect(statusSetArgs([]).ok).toBe(false);
  expect(statusSetArgs(["--note", "x"]).ok).toBe(false);
  const unknown = statusSetArgs(["finished"]);
  expect(unknown.ok).toBe(false);
  expect(unknown.ok ? "" : unknown.error.message).toContain("need_orchestrator");
});

test("the line says which agent declared what", () => {
  expect(
    formatStatusSet({
      agent: "lane",
      state: "background",
      until: Date.UTC(2026, 11, 7, 15, 0),
      note: "",
      appliesAt: "turn end",
    }),
  ).toEqual(["lane: turn will end as background until 2026-12-07T15:00:00.000Z"]);
  expect(
    formatStatusSet({
      agent: "lane",
      state: "done",
      until: null,
      note: "",
      appliesAt: "turn end",
    }),
  ).toEqual(["lane: turn will end as done"]);
});
