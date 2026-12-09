import { expect, test } from "bun:test";

import { agentStopReason } from "@/modules/gates/utils/agentStopReason.utils.ts";
import { FAKE_SELF } from "@/testing/fakes/process.fake.ts";
import { makeAppContext } from "@/testing/fixtures/appContext.fixture.ts";

import { StopReasonService } from "./stopReason.service.ts";

const RECORD = JSON.stringify({
  version: 1,
  installedAt: 1,
  files: [
    {
      kind: "settings",
      added: {
        hooks: [{ event: "Stop", command: "/installed/orch hook Stop" }],
        permissions: [],
        mcpServers: [],
      },
    },
  ],
});

test("the reason names the binary the install recorded", async () => {
  const ctx = makeAppContext();
  await ctx.gateways.fs.writeFile(ctx.paths.installRecord, RECORD);

  expect(await new StopReasonService(ctx).agentReason()).toBe(
    agentStopReason("/installed/orch"),
  );
});

test("with no install record it names the daemon's own binary", async () => {
  const ctx = makeAppContext();

  expect(await new StopReasonService(ctx).agentReason()).toBe(agentStopReason(FAKE_SELF));
});
