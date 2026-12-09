import { expect, test } from "bun:test";

import { formatHelp } from "./help.formatter.ts";

test("aligns each section on its longest usage and skips empty sections", () => {
  const lines = formatHelp({
    version: "0.1.0",
    commands: [
      { usage: "ping", summary: "check" },
      { usage: "daemon run", summary: "run" },
    ],
    transports: [],
    mcpTools: [{ name: "orch_ping", description: "check" }],
  });

  expect(lines).toEqual([
    "orch 0.1.0: supervisor for Claude Code orchestrators and agents",
    "",
    "usage: orch <command> [args]",
    "",
    "commands:",
    "  ping        check",
    "  daemon run  run",
    "",
    "mcp tools:",
    "  orch_ping  check",
  ]);
});
