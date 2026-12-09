import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";
import { SessionStartHook } from "@/modules/signals/index.ts";
import { makeSqliteMemory } from "@/testing/fakes/sqlite.fake.ts";
import { makeAppContext } from "@/testing/fixtures/appContext.fixture.ts";
import { migrate } from "@/testing/fixtures/journal.fixture.ts";

import { HookIngestOperation } from "./hookIngest.operation.ts";

const registry = createRegistry([HookIngestOperation], [SessionStartHook]);

test("hook.ingest is an RPC method only", () => {
  const [descriptor] = registry.operations;
  expect(descriptor?.surfaces).toEqual(["rpc"]);
});

test("a forwarded SessionStart reaches its hook, a Stop is accepted and dropped", async () => {
  const database = migrate(makeSqliteMemory());
  const ctx = makeAppContext({ openDatabase: () => database }, registry);
  const ingest = (event: string) =>
    registry.invokeOperation(ctx, {
      name: "hook.ingest",
      input: { event, terminalId: "t1", receivedAtMs: 1, payload: {} },
      caller: "agent",
      surface: "rpc",
    });

  expect(await ingest("SessionStart")).toEqual({
    ok: true,
    value: { accepted: true, handled: true, result: { claude: null } },
  });
  expect(await ingest("Stop")).toEqual({
    ok: true,
    value: { accepted: true, handled: false, result: null },
  });
  const unknown = await ingest("Bogus");
  expect(unknown.ok ? "" : unknown.error.code).toBe("invalid_input");
});
