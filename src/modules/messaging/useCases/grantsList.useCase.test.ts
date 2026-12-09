import { describe, expect, test } from "bun:test";

import { GrantsListOutputSchema } from "@/modules/messaging/schemas/grant.schema.ts";
import { recordOf } from "@/testing/fixtures/events.fixture.ts";
import {
  AGENT_TERMINAL,
  API_TERMINAL,
  makeMessagingHarness,
  ORCH_TERMINAL,
  OTHER_ORCH_TERMINAL,
  WRITER_TERMINAL,
} from "@/testing/fixtures/messaging.fixture.ts";

async function stocked() {
  const harness = makeMessagingHarness();
  await harness.call(
    "messaging.grant_record",
    { agent: "lane", what: "deploy to stage" },
    ORCH_TERMINAL,
  );
  await harness.call(
    "messaging.grant_record",
    { agent: "api", what: "write to the prod DB", until: "1h" },
    ORCH_TERMINAL,
  );
  await harness.call(
    "messaging.grant_record",
    { agent: "writer", what: "publish the docs" },
    OTHER_ORCH_TERMINAL,
  );
  return harness;
}

async function whats(
  harness: Awaited<ReturnType<typeof stocked>>,
  terminal: string | null,
  input: { agent?: string } = {},
) {
  const listed = await harness.call("messaging.grants_list", input, terminal);
  return GrantsListOutputSchema.parse(recordOf(listed)).grants.map((grant) => grant.what);
}

describe("who sees which grants", () => {
  test("an agent sees its own; the orchestrator its agents'; the user everyone's", async () => {
    const harness = await stocked();

    expect(await whats(harness, AGENT_TERMINAL)).toEqual(["deploy to stage"]);
    expect(await whats(harness, API_TERMINAL)).toEqual(["write to the prod DB"]);
    expect(await whats(harness, ORCH_TERMINAL)).toEqual([
      "deploy to stage",
      "write to the prod DB",
    ]);
    expect(await whats(harness, null)).toEqual([
      "deploy to stage",
      "write to the prod DB",
      "publish the docs",
    ]);
    expect(await whats(harness, WRITER_TERMINAL)).toEqual(["publish the docs"]);
  });

  test("an agent cannot widen its view with the agent filter", async () => {
    const harness = await stocked();

    expect(await whats(harness, AGENT_TERMINAL, { agent: "api" })).toEqual([]);
    expect(await whats(harness, ORCH_TERMINAL, { agent: "api" })).toEqual([
      "write to the prod DB",
    ]);
  });

  test("a grant that has lapsed is no longer listed", async () => {
    const harness = await stocked();

    harness.clock.advanceMs(3_600_001);

    expect(await whats(harness, ORCH_TERMINAL)).toEqual(["deploy to stage"]);
  });
});
