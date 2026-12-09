import { describe, expect, test } from "bun:test";

import { blockStop } from "@/modules/gates/index.ts";
import { QUESTION_BLOCKS, recordOf } from "@/testing/fixtures/events.fixture.ts";
import { configFrom } from "@/testing/fixtures/journal.fixture.ts";
import {
  AGENT_TERMINAL,
  API_ID,
  API_TERMINAL,
  makeMessagingHarness,
  ORCH_TERMINAL,
  WRITER_TERMINAL,
} from "@/testing/fixtures/messaging.fixture.ts";

const DIRECT = configFrom({ orchestrators: { billing: { messaging: "direct" } } });
const VIA = configFrom({ orchestrators: { billing: { messaging: "via_orchestrator" } } });
const TEXT = "the schema is in db/schema.sql, migrate before you test";

function message(to: string, text = TEXT) {
  return { to, text };
}

describe("the policy matrix: an agent writes to a sibling in the same orchestrator", () => {
  test.each([
    ["default", configFrom({})],
    ["via_orchestrator", VIA],
  ] as const)(
    "via_orchestrator (the default) hands it to the orchestrator as a wake and delivers nothing (%s)",
    async (_label, config) => {
      const harness = makeMessagingHarness(config);
      harness.atRest(API_TERMINAL);

      const sent = await harness.call(
        "messaging.message",
        message("api"),
        AGENT_TERMINAL,
      );
      await harness.dispatch();

      expect(sent).toMatchObject({
        ok: true,
        value: { route: "relay", from: "lane", to: "api" },
      });
      expect(harness.wakes()).toEqual([`message | lane asks to tell api: ${TEXT}`]);
      expect(harness.herdrCore.sent).toEqual([]);
      expect(harness.messages.pendingFor(API_ID)).toEqual([]);
    },
  );

  test("direct delivers it to the other agent, typed as orch's own words, and wakes nobody", async () => {
    const harness = makeMessagingHarness(DIRECT);
    harness.atRest(API_TERMINAL);

    const sent = await harness.call("messaging.message", message("api"), AGENT_TERMINAL);
    await harness.dispatch();

    expect(sent).toMatchObject({ ok: true, value: { route: "direct", to: "api" } });
    expect(harness.herdrCore.sent).toEqual([
      { terminalId: API_TERMINAL, text: `<orch from="lane">${TEXT}</orch>` },
    ]);
    expect(harness.wakes()).toEqual([]);
    expect(harness.messages.pendingFor(API_ID)).toEqual([]);
  });

  test("a direct message names its sender by agent, and a reply goes back the same way", async () => {
    const harness = makeMessagingHarness(DIRECT);
    harness.atRest(API_TERMINAL);
    harness.atRest(AGENT_TERMINAL);

    await harness.call(
      "messaging.message",
      message("api", "what is the port?"),
      AGENT_TERMINAL,
    );
    await harness.call("messaging.message", message("lane", "4000"), API_TERMINAL);
    await harness.dispatch();

    expect(harness.herdrCore.sent).toHaveLength(2);
    expect(harness.herdrCore.sent).toContainEqual({
      terminalId: API_TERMINAL,
      text: '<orch from="lane">what is the port?</orch>',
    });
    expect(harness.herdrCore.sent).toContainEqual({
      terminalId: AGENT_TERMINAL,
      text: '<orch from="api">4000</orch>',
    });
  });
});

describe("what an agent writes to the orchestrator, and the orchestrator to an agent", () => {
  test.each([
    ["default", configFrom({})],
    ["direct", DIRECT],
  ] as const)(
    "an agent's words to the orchestrator are a wake, whatever the policy (%s)",
    async (_label, config) => {
      const harness = makeMessagingHarness(config);

      const sent = await harness.call(
        "messaging.message",
        message("orchestrator", "the build is red"),
        AGENT_TERMINAL,
      );

      expect(sent).toMatchObject({
        ok: true,
        value: { route: "orchestrator", to: "billing" },
      });
      expect(harness.wakes()).toEqual(["message | lane writes: the build is red"]);
    },
  );

  test.each([
    ["default", configFrom({})],
    ["direct", DIRECT],
  ] as const)(
    "the orchestrator writes to its agent directly, whatever the policy: that is how it passes a message on (%s)",
    async (_label, config) => {
      const harness = makeMessagingHarness(config);
      harness.atRest(API_TERMINAL);

      const sent = await harness.call(
        "messaging.message",
        message("api", "lane says: the schema is ready"),
        ORCH_TERMINAL,
      );
      await harness.dispatch();

      expect(sent).toMatchObject({
        ok: true,
        value: { route: "direct", from: "billing" },
      });
      expect(harness.herdrCore.sent).toEqual([
        {
          terminalId: API_TERMINAL,
          text: '<orch from="billing">lane says: the schema is ready</orch>',
        },
      ]);
    },
  );
});

describe("nothing crosses to another orchestrator", () => {
  test.each([
    ["default", configFrom({})],
    ["direct", DIRECT],
  ] as const)(
    "an agent of billing cannot write to docs' agent, by name or by id, under either policy (%s)",
    async (_label, config) => {
      const harness = makeMessagingHarness(config);
      harness.atRest(WRITER_TERMINAL);

      const byName = await harness.call(
        "messaging.message",
        message("writer"),
        AGENT_TERMINAL,
      );
      const byId = await harness.call(
        "messaging.message",
        message("ag-3"),
        AGENT_TERMINAL,
      );
      const fromOrchestrator = await harness.call(
        "messaging.message",
        message("writer"),
        ORCH_TERMINAL,
      );
      await harness.dispatch();

      for (const refused of [byName, byId, fromOrchestrator]) {
        expect(refused).toMatchObject({ ok: false, error: { code: "forbidden" } });
      }
      expect(harness.herdrCore.sent).toEqual([]);
      expect(harness.wakes()).toEqual([]);
    },
  );

  test("a name nobody has is not found, and the refusal says how to reach the orchestrator", async () => {
    const harness = makeMessagingHarness(DIRECT);

    const missing = await harness.call(
      "messaging.message",
      message("nobody"),
      AGENT_TERMINAL,
    );

    expect(missing).toMatchObject({
      ok: false,
      error: { code: "not_found", message: expect.stringContaining("orchestrator") },
    });
  });
});

describe("who may write", () => {
  test("The user at a plain terminal has no sender, and an agent cannot write to itself", async () => {
    const harness = makeMessagingHarness(DIRECT);

    const person = await harness.call("messaging.message", message("lane"), null);
    const self = await harness.call("messaging.message", message("lane"), AGENT_TERMINAL);
    const orchestratorToItself = await harness.call(
      "messaging.message",
      message("orchestrator"),
      ORCH_TERMINAL,
    );

    expect(
      [person, self, orchestratorToItself].map((r) => (r.ok ? "ok" : r.error.code)),
    ).toEqual(["forbidden", "invalid_input", "invalid_input"]);
  });

  test("a released agent cannot be written to", async () => {
    const harness = makeMessagingHarness(DIRECT);
    await harness.call("agents.release", { agent: "api" }, null);

    const refused = await harness.call(
      "messaging.message",
      message("api"),
      AGENT_TERMINAL,
    );

    expect(refused).toMatchObject({
      ok: false,
      error: {
        code: "not_found",
        message: expect.stringContaining("not found (released)"),
      },
    });
  });
});

describe("every message is logged and shows in Activity", () => {
  test("a direct message, a relayed one and one to the orchestrator are each an fyi event: from -> to: text", async () => {
    const harness = makeMessagingHarness(DIRECT);
    const relayed = makeMessagingHarness(VIA);

    await harness.call("messaging.message", message("api", "ping"), AGENT_TERMINAL);
    await harness.call(
      "messaging.message",
      message("orchestrator", "pong"),
      AGENT_TERMINAL,
    );
    await relayed.call("messaging.message", message("api", "relay me"), AGENT_TERMINAL);

    const titles = (h: typeof harness) =>
      h.database
        .query<{ kind: string; state: string; title: string }>(
          "SELECT kind, state, title FROM queue_events ORDER BY created_at, id",
          [],
        )
        .map((row) => `${row.kind}/${row.state}: ${row.title}`);
    expect(titles(harness)).toEqual([
      "fyi/resolved: lane → api: ping",
      "fyi/resolved: lane → billing: pong",
    ]);
    expect(titles(relayed)).toEqual(["fyi/resolved: lane → api: relay me"]);
  });

  test("a long message gets a short title; the whole text is in the event", async () => {
    const harness = makeMessagingHarness(DIRECT);
    const long = `${"word ".repeat(60)}end`;

    await harness.call("messaging.message", message("api", long), AGENT_TERMINAL);

    const [row] = harness.database.query<{ title: string; blocks: string }>(
      "SELECT title, blocks FROM queue_events",
      [],
    );
    expect(row?.title.length).toBeLessThanOrEqual(90);
    expect(row?.title.endsWith("…")).toBe(true);
    expect(row?.blocks).toContain("end");
  });
});

describe("delivery uses the events path", () => {
  test("a recipient that is busy gets it as the reason of its next Stop, and it is not typed as well", async () => {
    const harness = makeMessagingHarness(DIRECT);

    await harness.call("messaging.message", message("api"), AGENT_TERMINAL);
    await harness.dispatch();
    const whileBusy = harness.herdrCore.sent.length;
    await harness.call("agents.status_set", { state: "done", note: "" }, API_TERMINAL);
    const stop = await harness.hook("Stop", {}, API_TERMINAL);
    harness.clock.advanceMs(60_000);
    await harness.dispatch();

    expect(whileBusy).toBe(0);
    expect(stop).toEqual(blockStop(`<orch from="lane">${TEXT}</orch>`));
    expect(harness.herdrCore.sent).toEqual([]);
    expect(harness.messages.pendingFor(API_ID)).toEqual([]);
    expect(harness.messages.byId("ms-6")).toMatchObject({ via: "stop" });
  });

  test("the typed message comes back as the recipient's prompt without reading as the user at the keyboard", async () => {
    const harness = makeMessagingHarness(DIRECT);
    harness.atRest(API_TERMINAL);
    await harness.call("messaging.message", message("api"), AGENT_TERMINAL);
    await harness.dispatch();

    await harness.hook(
      "UserPromptSubmit",
      { prompt: harness.herdrCore.sent[0]?.text ?? "" },
      API_TERMINAL,
    );
    const afterOrch = harness.agents.byId(API_ID)?.personActiveUntil;
    await harness.hook(
      "UserPromptSubmit",
      { prompt: "and also check the index" },
      API_TERMINAL,
    );

    expect(afterOrch).toBeNull();
    expect(harness.agents.byId(API_ID)?.personActiveUntil).not.toBeNull();
  });

  test("a recipient blocked in event_wait takes the message as that call's result, and nothing is typed", async () => {
    const harness = makeMessagingHarness(DIRECT);
    harness.atRest(API_TERMINAL);
    const raised = await harness.call(
      "events.create",
      { kind: "question", title: "Which database?", blocks: QUESTION_BLOCKS },
      API_TERMINAL,
    );
    const id = String(recordOf(raised)["id"]);
    const waiting = harness.call("events.wait", { id, timeout: 600 }, API_TERMINAL);
    await Bun.sleep(0);

    await harness.call("messaging.message", message("api", "use sqlite"), AGENT_TERMINAL);
    const waited = await waiting;
    await harness.dispatch();

    expect(recordOf(waited)).toMatchObject({
      id,
      status: "message",
      state: "open",
      message: '<orch from="lane">use sqlite</orch>',
    });
    expect(harness.herdrCore.sent).toEqual([]);
    expect(harness.messages.pendingFor(API_ID)).toEqual([]);
  });

  test("text on several lines is typed as one line", async () => {
    const harness = makeMessagingHarness(DIRECT);
    harness.atRest(API_TERMINAL);

    await harness.call(
      "messaging.message",
      message("api", "first\n\nsecond   line"),
      AGENT_TERMINAL,
    );
    await harness.dispatch();

    expect(harness.herdrCore.sent[0]?.text).toBe(
      '<orch from="lane">first second line</orch>',
    );
  });
});
