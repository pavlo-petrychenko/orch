import { expect, test } from "bun:test";

import { InstalledHooksSchema } from "./installRecord.schema.ts";

test("the hooks of every installed file are read; the rest of the record is not needed", () => {
  const parsed = InstalledHooksSchema.safeParse({
    version: 1,
    files: [
      {
        kind: "settings",
        path: "/x",
        added: {
          hooks: [{ event: "Stop", command: "/o hook Stop" }],
          permissions: ["mcp__orch"],
          mcpServers: [],
        },
      },
    ],
  });

  expect(parsed.success).toBe(true);
  expect(InstalledHooksSchema.safeParse({ files: [{ added: {} }] }).success).toBe(false);
});
