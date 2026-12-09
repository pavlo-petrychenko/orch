import { expect, test } from "bun:test";

import type { StatusOutput } from "@/modules/orchestrators/schemas/status.schema.ts";

import { formatList, formatStatus, statusArgs } from "./status.formatter.ts";

const OUTPUT: StatusOutput = {
  now: 600_000,
  orchestrators: [
    {
      id: "or-1",
      name: "billing",
      terminal: "t1",
      locks: [],
      openWakes: [
        { id: "wk-3", reason: "turn_ended", body: "agent lane: turn ended (done)" },
      ],
      agents: [
        {
          id: "ag-1",
          name: "lane",
          terminal: "t2",
          state: "background",
          since: 0,
          deadlineAt: 900_000,
          line: "background until x",
          personActive: true,
          personPrompt: { at: 60_000, text: "fix the flaky test" },
          grants: [],
        },
      ],
    },
  ],
};

test("golden: status shows orchestrators, wakes and agents; list only agents", () => {
  expect(formatStatus(OUTPUT)).toEqual([
    "billing (or-1) in t1: 1 open wake(s), 1 agent(s)",
    "  wake wk-3 [turn_ended] agent lane: turn ended (done)",
    '  lane (t2) background for 10m, due in 5m, person active since 00:01:00Z by "fix the flaky test": background until x',
  ]);
  expect(formatList(OUTPUT)).toEqual([
    'billing/lane (t2) background for 10m, due in 5m, person active since 00:01:00Z by "fix the flaky test": background until x',
  ]);
  expect(formatStatus({ now: 0, orchestrators: [] })).toEqual([
    "no orchestrators registered",
  ]);
  expect(formatList({ now: 0, orchestrators: [] })).toEqual(["no agents"]);
  expect(statusArgs(["--orchestrator", "billing"])).toEqual({
    ok: true,
    value: { orchestrator: "billing" },
  });
});

test("golden: an agent's grants and the locks of its orchestrator are lines of their own", () => {
  const first = OUTPUT.orchestrators[0];
  const agent = first?.agents[0];
  if (first === undefined || agent === undefined) throw new Error("no fixture agent");
  const output: StatusOutput = {
    ...OUTPUT,
    orchestrators: [
      {
        ...first,
        agents: [
          {
            ...agent,
            grants: [
              {
                what: "deploy to stage",
                scope: "api only",
                until: Date.UTC(2026, 11, 7, 15, 30),
              },
              { what: "write to the prod DB", scope: null, until: null },
            ],
          },
        ],
        locks: [
          {
            name: "prod",
            holder: {
              agent: "lane",
              reason: "deploy",
              expiresAt: Date.UTC(2026, 11, 7, 16),
            },
            queue: [{ agent: "api", reason: "migrate" }],
          },
          { name: "stage", holder: null, queue: [] },
        ],
      },
    ],
  };

  const lines = formatStatus(output);

  expect(lines.slice(3)).toEqual([
    "    grant: deploy to stage [api only], until 2026-12-07T15:30:00.000Z",
    "    grant: write to the prod DB",
    "  lock prod: held by lane (deploy) until 2026-12-07T16:00:00.000Z, waiting: api",
    "  lock stage: free",
  ]);
});
