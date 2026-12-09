import { describe, expect, test } from "bun:test";

import { chooseWorkspace, workspaceIds } from "./workspace.utils.ts";

const CONFIGURED = [
  { id: "acme", label: "acme", path: "~/code/acme" },
  { id: "personal", label: "Personal", path: "/p" },
];

describe("chooseWorkspace", () => {
  test("an id is the folder the config gives it", () => {
    expect(chooseWorkspace("acme", CONFIGURED)).toEqual({
      kind: "folder",
      raw: "~/code/acme",
    });
  });

  test("other is no workspace at all", () => {
    expect(chooseWorkspace("other", CONFIGURED)).toEqual({ kind: "other" });
  });

  test("an absolute or ~ path is taken as it is", () => {
    expect(chooseWorkspace("/some/where", CONFIGURED)).toEqual({
      kind: "folder",
      raw: "/some/where",
    });
    expect(chooseWorkspace("~/x", CONFIGURED)).toEqual({
      kind: "folder",
      raw: "~/x",
    });
  });

  test("a word that is no id and a relative path are neither", () => {
    expect(chooseWorkspace("work", CONFIGURED)).toBeNull();
    expect(chooseWorkspace("ws/app", CONFIGURED)).toBeNull();
  });
});

test("the ids end with other", () => {
  expect(workspaceIds(CONFIGURED)).toBe("acme, personal, other");
});
