import { expect, test } from "bun:test";

import { binaryFromInstallRecord } from "./orchBinary.utils.ts";

const record = (command: string) =>
  JSON.stringify({
    version: 1,
    installedAt: 1,
    files: [
      { kind: "mcp", added: { hooks: [], permissions: [], mcpServers: ["orch"] } },
      {
        kind: "settings",
        added: {
          hooks: [{ event: "Stop", command }],
          permissions: [],
          mcpServers: [],
        },
      },
    ],
  });

test("the binary is what the first recorded hook runs, quoted as it was installed", () => {
  expect(binaryFromInstallRecord(record("/Users/p/.orch/bin/orch hook Stop"))).toBe(
    "/Users/p/.orch/bin/orch",
  );
  expect(binaryFromInstallRecord(record("'/Users/p/My Tools/orch' hook Stop"))).toBe(
    "'/Users/p/My Tools/orch'",
  );
  expect(binaryFromInstallRecord(record("/bin/orch something else"))).toBeNull();
});

test("an unreadable record, one with no hooks, or another shape names no binary", () => {
  expect(binaryFromInstallRecord("not json")).toBeNull();
  expect(binaryFromInstallRecord("{}")).toBeNull();
  expect(binaryFromInstallRecord('{"files":[]}')).toBeNull();
});
