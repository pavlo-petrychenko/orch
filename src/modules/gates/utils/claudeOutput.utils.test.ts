import { expect, test } from "bun:test";

import {
  allowPermission,
  blockStop,
  denyPermission,
  denyTool,
} from "./claudeOutput.utils.ts";

test("the two answers have the shapes Claude Code reads", () => {
  expect(denyTool("no")).toEqual({
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: "no",
    },
  });
  expect(blockStop("go on")).toEqual({ decision: "block", reason: "go on" });
});

test("the permission answers have the shapes recorded from a real session", () => {
  expect(allowPermission([])).toEqual({
    hookSpecificOutput: {
      hookEventName: "PermissionRequest",
      decision: { behavior: "allow" },
    },
  });
  expect(denyPermission("not now")).toEqual({
    hookSpecificOutput: {
      hookEventName: "PermissionRequest",
      decision: { behavior: "deny", message: "not now" },
    },
  });
});

test("allow always hands Claude's own suggestions back as the permissions to add", () => {
  const suggestions = [
    { type: "addDirectories", directories: ["/p"], destination: "session" },
  ];

  expect(allowPermission(suggestions)).toEqual({
    hookSpecificOutput: {
      hookEventName: "PermissionRequest",
      decision: { behavior: "allow", updatedPermissions: suggestions },
    },
  });
});
