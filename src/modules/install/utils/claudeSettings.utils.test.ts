import { expect, test } from "bun:test";

import {
  hookCommand,
  settingsText,
  withHooks,
  withMcpServer,
  withoutHooks,
  withoutMcpServers,
  withoutPermissions,
  withPermission,
} from "./claudeSettings.utils.ts";

test("a hook command quotes only words that need it", () => {
  expect(hookCommand(["/usr/bin/orch"], "Stop")).toBe("/usr/bin/orch hook Stop");
  expect(hookCommand(["/a b/bun", "/x/it's.ts"], "Stop")).toBe(
    `'/a b/bun' '/x/it'\\''s.ts' hook Stop`,
  );
});

test("adding is idempotent and removing takes out only what was added", () => {
  const hook = { event: "Stop", command: "orch hook Stop", timeoutSeconds: 5 };
  const first = withHooks({}, [hook]);
  const second = withHooks(first.settings, [hook]);
  const allowed = withPermission(
    withPermission(second.settings, "mcp__orch").settings,
    "mcp__orch",
  );
  const served = withMcpServer(allowed.settings, "orch", { command: "orch" });

  expect(first.added).toEqual([{ event: "Stop", command: "orch hook Stop" }]);
  expect(second.added).toEqual([]);
  expect(allowed.added).toEqual([]);
  expect(withMcpServer(served.settings, "orch", {}).added).toEqual([]);
  const cleaned = withoutMcpServers(
    withoutPermissions(withoutHooks(served.settings, first.added), ["mcp__orch"]),
    ["orch"],
  );
  expect(cleaned).toEqual({ permissions: { allow: [] }, mcpServers: {} });
  expect(withoutHooks({}, first.added)).toEqual({});
  expect(settingsText({ a: 1 })).toBe('{\n  "a": 1\n}\n');
});
