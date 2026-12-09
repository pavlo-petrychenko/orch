import { expect, test } from "bun:test";

import { FAKE_SELF } from "@/testing/fakes/process.fake.ts";
import { makeAppContext } from "@/testing/fixtures/appContext.fixture.ts";

import { OrchCommandService } from "./orchCommand.service.ts";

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

test("before any read it is the daemon's own binary; after a refresh, the one the install recorded", async () => {
  const ctx = makeAppContext();
  await ctx.gateways.fs.writeFile(ctx.paths.installRecord, RECORD);
  const service = new OrchCommandService(ctx);

  const before = service.command();
  const refreshed = await service.refresh();

  expect([before, refreshed, service.command()]).toEqual([
    FAKE_SELF,
    "/installed/orch",
    "/installed/orch",
  ]);
});

test("with no install record it is the daemon's own binary", async () => {
  const service = new OrchCommandService(makeAppContext());

  expect(await service.refresh()).toBe(FAKE_SELF);
  expect(service.command()).toBe(FAKE_SELF);
});
