import { describe, expect, test } from "bun:test";

import type { JsonRecord } from "@/core/types/json.typedefs.ts";
import type { HerdrTerminal } from "@/gateways/herdrCore/herdrCore.typedefs.ts";
import { AdoptOutputSchema } from "@/modules/agents/schemas/adopt.schema.ts";
import { AgentRepository, ProjectionsRepository } from "@/modules/journal/index.ts";
import type { HerdrCoreFake } from "@/testing/fakes/herdrCore.fake.ts";
import {
  AGENT_TERMINAL,
  makeSignalsHarness,
  ORCH_ID,
} from "@/testing/fixtures/signals.fixture.ts";

test("adopting labels the terminal; a session at rest starts in turn_ended and a hook from it is seen", async () => {
  const harness = makeSignalsHarness();
  harness.herdrCore.setStatus("t9", "done");

  const adopted = await harness.call(
    "agents.adopt",
    { terminal: "t9", orchestrator: "billing" },
    null,
  );
  await harness.hook("Stop", { stop_hook_active: true }, "t9");

  expect(adopted).toMatchObject({
    ok: true,
    value: { name: "t9", orchestrator: "billing", state: "turn_ended" },
  });
  const agentId = AdoptOutputSchema.parse(adopted.ok ? adopted.value : null).agentId;
  expect(harness.herdrCore.labelled.at(-1)).toEqual({
    terminalId: "t9",
    labels: { "orch.owner": ORCH_ID, "orch.agent": agentId },
  });
  expect(new AgentRepository(harness.ctx).byTerminal("t9")?.state).toBe("turn_ended");
});

async function adoptedIn(terminal: Partial<HerdrTerminal>) {
  const harness = makeSignalsHarness();
  harness.herdrCore.setTerminal("t9", terminal);
  const adopted = await harness.call(
    "agents.adopt",
    { terminal: "t9", orchestrator: "billing" },
    null,
  );
  const rest = new ProjectionsRepository(harness.ctx).terminalRest("t9");
  return { harness, adopted, rest };
}

describe("where an adopted session starts", () => {
  const AT_REST = "turn_ended | t9 is at rest since adoption; read its screen";

  test("a done or an idle session is at rest: turn_ended, the terminal marked at rest, one wake now", async () => {
    const results = await Promise.all([
      adoptedIn({ status: "done" }),
      adoptedIn({ status: "idle" }),
    ]);

    for (const { harness, adopted, rest } of results) {
      expect(adopted).toMatchObject({ ok: true, value: { state: "turn_ended" } });
      expect(rest?.state).toBe("at_rest");
      expect(harness.wakes()).toEqual([AT_REST]);
    }
  });

  test("a session blocked on a permission starts in waiting_permission with a wake, and is not at rest", async () => {
    const { harness, adopted, rest } = await adoptedIn({
      status: "blocked",
      statusKind: "permission",
    });

    expect(adopted).toMatchObject({ ok: true, value: { state: "waiting_permission" } });
    expect(rest).toBeNull();
    expect(harness.wakes()).toEqual([
      "waiting_permission | t9 is waiting on a permission prompt since adoption; read its screen",
    ]);
  });

  test("a working session, or one blocked on something else, starts in working with no wake", async () => {
    const results = [
      await adoptedIn({ status: "working" }),
      await adoptedIn({ status: "blocked", statusKind: "question" }),
      await adoptedIn({ status: "unknown" }),
    ];

    for (const { harness, adopted, rest } of results) {
      expect(adopted).toMatchObject({ ok: true, value: { state: "working" } });
      expect(rest).toBeNull();
      expect(harness.wakes()).toEqual([]);
    }
  });

  test("an agent adopted at rest leaves it when it takes its next turn", async () => {
    const { harness } = await adoptedIn({ status: "done" });

    await harness.hook("UserPromptSubmit", { prompt: "go" }, "t9");

    expect(new AgentRepository(harness.ctx).byTerminal("t9")?.state).toBe("working");
  });
});

async function adoptNamed(setup: (herdr: HerdrCoreFake) => void) {
  const harness = makeSignalsHarness();
  setup(harness.herdrCore);
  const adopted = await harness.call(
    "agents.adopt",
    { terminal: "t9", orchestrator: "billing" },
    null,
  );
  return adopted.ok ? AdoptOutputSchema.parse(adopted.value).name : adopted.error.code;
}

describe("the default agent name", () => {
  const SPACE = { id: "sp1", name: "website" };

  test("is the Herdr space name of the terminal", async () => {
    expect(await adoptNamed((herdr) => herdr.setTerminal("t9", { space: SPACE }))).toBe(
      "website",
    );
  });

  test("counts only the Claude terminals of the space, and a shell beside it does not make it -1", async () => {
    expect(
      await adoptNamed((herdr) => {
        herdr.setTerminal("t9", { space: SPACE, createdMs: 5 });
        herdr.setTerminal("t10", { space: SPACE, claude: false, createdMs: 6 });
        herdr.setTerminal("t11", { space: { id: "sp2", name: "other" }, createdMs: 1 });
      }),
    ).toBe("website");
  });

  test("with more than one Claude terminal in the space it is <space>-<n> in start order", async () => {
    const names = [
      await adoptNamed((herdr) => {
        herdr.setTerminal("t9", { space: SPACE, createdMs: 9 });
        herdr.setTerminal("t3", { space: SPACE, createdMs: 3 });
      }),
      await adoptNamed((herdr) => {
        herdr.setTerminal("t9", { space: SPACE, createdMs: 1 });
        herdr.setTerminal("t3", { space: SPACE, createdMs: 3 });
      }),
    ];

    expect(names).toEqual(["website-2", "website-1"]);
  });

  test("falls back to the terminal id with no space, and a taken name gets the next free suffix", async () => {
    expect(await adoptNamed((herdr) => herdr.setStatus("t9", "done"))).toBe("t9");
    expect(
      await adoptNamed((herdr) =>
        herdr.setTerminal("t9", { space: { id: "s", name: "lane" } }),
      ),
    ).toBe("lane-2");
  });

  test("--name still wins", async () => {
    const harness = makeSignalsHarness();
    harness.herdrCore.setTerminal("t9", { space: SPACE });

    const adopted = await harness.call(
      "agents.adopt",
      { terminal: "t9", orchestrator: "billing", name: "mine" },
      null,
    );

    expect(adopted).toMatchObject({ ok: true, value: { name: "mine" } });
  });
});

test("an unknown orchestrator, an owned terminal, a missing terminal and a taken name are refused", async () => {
  const harness = makeSignalsHarness();
  harness.herdrCore.setStatus("t9", "done");
  const code = async (input: JsonRecord) => {
    const result = await harness.call("agents.adopt", input, null);
    return result.ok ? "ok" : result.error.code;
  };

  expect(
    await Promise.all([
      code({ terminal: "t9", orchestrator: "nobody" }),
      code({ terminal: AGENT_TERMINAL, orchestrator: "billing" }),
      code({ terminal: "t-gone", orchestrator: "billing" }),
      code({ terminal: "t9", orchestrator: "billing", name: "lane" }),
    ]),
  ).toEqual(["not_found", "conflict", "not_found", "conflict"]);
});

describe("a released agent's name", () => {
  test("is free to adopt again, for --name and for the default name", async () => {
    const harness = makeSignalsHarness();
    harness.herdrCore.setStatus("t9", "done");
    const agents = new AgentRepository(harness.ctx);
    const released = await harness.call("agents.release", { agent: "lane" }, null);

    const adopted = await harness.call(
      "agents.adopt",
      { terminal: "t9", orchestrator: "billing", name: "lane" },
      null,
    );

    expect(released.ok).toBe(true);
    expect(adopted).toMatchObject({ ok: true, value: { name: "lane" } });
    expect(agents.byName(ORCH_ID, "lane")).toMatchObject({
      terminalId: "t9",
      releasedAt: null,
    });
    expect(agents.byId("ag-1")).toMatchObject({ name: "lane", state: "released" });
  });

  test("does not count for the -2 suffix, but a live one still does", async () => {
    const harness = makeSignalsHarness();
    const { herdrCore } = harness;
    herdrCore.setTerminal("t9", { space: { id: "sp9", name: "lane" } });
    herdrCore.setTerminal("t10", { space: { id: "sp10", name: "lane" } });
    await harness.call("agents.release", { agent: "lane" }, null);

    const first = await harness.call(
      "agents.adopt",
      { terminal: "t9", orchestrator: "billing" },
      null,
    );
    const second = await harness.call(
      "agents.adopt",
      { terminal: "t10", orchestrator: "billing" },
      null,
    );

    expect(first).toMatchObject({ ok: true, value: { name: "lane" } });
    expect(second).toMatchObject({ ok: true, value: { name: "lane-2" } });
  });
});
