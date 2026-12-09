import { expect, test } from "bun:test";

import { formatNew, newArgs } from "./new.formatter.ts";

test("new takes the name, a required --workspace and any number of --scope", () => {
  expect(newArgs(["t1", "--workspace", "/ws", "--scope", "/a", "--scope", "/b"])).toEqual(
    {
      ok: true,
      value: { name: "t1", workspace: "/ws", scope: ["/a", "/b"] },
    },
  );
  expect(newArgs(["t1"]).ok).toBe(false);
  expect(newArgs([]).ok).toBe(false);
});

test("new takes an optional --model of opus or fable and refuses any other", () => {
  expect(newArgs(["t1", "--workspace", "/ws", "--model", "fable"])).toEqual({
    ok: true,
    value: { name: "t1", workspace: "/ws", scope: [], model: "fable" },
  });
  expect(newArgs(["t1", "--workspace", "/ws"])).toEqual({
    ok: true,
    value: { name: "t1", workspace: "/ws", scope: [] },
  });
  expect(newArgs(["t1", "--workspace", "/ws", "--model", "haiku"]).ok).toBe(false);
  expect(newArgs(["t1", "--workspace", "/ws", "--model"]).ok).toBe(false);
});

test("the new output says where it runs, or why it does not yet", () => {
  const output = {
    orchestratorId: "or-1",
    name: "t1",
    home: "/h",
    workspace: "/ws",
    sessionId: "s",
    terminal: "t-1",
    argv: [],
    started: true,
    error: null,
  };
  expect(formatNew(output)).toEqual([
    "orchestrator t1 (or-1) running in t-1",
    "home /h",
    "workspace /ws",
    "session s",
  ]);
  expect(formatNew({ ...output, started: false, terminal: null, error: "down" })[0]).toBe(
    "orchestrator t1 (or-1) not started yet (down); orch keeps trying",
  );
});
