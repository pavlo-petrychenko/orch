import { describe, expect, test } from "bun:test";

import { AppendService } from "@/modules/journal/index.ts";
import { configFrom } from "@/testing/fixtures/journal.fixture.ts";
import {
  AGENT_TERMINAL,
  makeMessagingHarness,
  ORCH_ID,
  ORCH_TERMINAL,
} from "@/testing/fixtures/messaging.fixture.ts";

import { AgentMessagingService, type Party } from "./agentMessaging.service.ts";

function serviceFor(
  harness: ReturnType<typeof makeMessagingHarness>,
  terminalId: string | null,
) {
  return new AgentMessagingService({
    ...harness.ctx,
    caller: { scope: terminalId === null ? "person" : "agent", terminalId },
  });
}

const LANE: Party = {
  orchestratorId: ORCH_ID,
  agentId: "ag-1",
  name: "lane",
  terminalId: AGENT_TERMINAL,
};
const API: Party = {
  orchestratorId: ORCH_ID,
  agentId: "ag-2",
  name: "api",
  terminalId: "t-api",
};
const BILLING: Party = {
  orchestratorId: ORCH_ID,
  agentId: null,
  name: "billing",
  terminalId: ORCH_TERMINAL,
};

describe("the sender is whoever the terminal is", () => {
  test("an agent speaks as itself, an orchestrator as itself, a person has no voice", () => {
    const harness = makeMessagingHarness();

    expect(serviceFor(harness, AGENT_TERMINAL).sender("agent_message")).toEqual({
      ok: true,
      value: LANE,
    });
    expect(serviceFor(harness, ORCH_TERMINAL).sender("agent_message")).toEqual({
      ok: true,
      value: BILLING,
    });
    expect(serviceFor(harness, null).sender("agent_message")).toMatchObject({
      ok: false,
      error: { code: "forbidden" },
    });
  });
});

describe("the policy decides the route", () => {
  test("to the orchestrator is always the orchestrator route", () => {
    const harness = makeMessagingHarness();

    expect(serviceFor(harness, AGENT_TERMINAL).routeOf(LANE, BILLING)).toBe(
      "orchestrator",
    );
  });

  test("from the orchestrator to an agent is always direct", () => {
    const harness = makeMessagingHarness();

    expect(serviceFor(harness, ORCH_TERMINAL).routeOf(BILLING, LANE)).toBe("direct");
  });

  test("between agents it is relay under via_orchestrator and direct under direct", () => {
    const via = makeMessagingHarness(
      configFrom({ orchestrators: { billing: { messaging: "via_orchestrator" } } }),
    );
    const direct = makeMessagingHarness(
      configFrom({ orchestrators: { billing: { messaging: "direct" } } }),
    );
    const unset = makeMessagingHarness();

    expect(serviceFor(via, AGENT_TERMINAL).routeOf(LANE, API)).toBe("relay");
    expect(serviceFor(unset, AGENT_TERMINAL).policyOf(ORCH_ID)).toBe("via_orchestrator");
    expect(serviceFor(direct, AGENT_TERMINAL).routeOf(LANE, API)).toBe("direct");
    expect(serviceFor(direct, AGENT_TERMINAL).policyOf("or-2")).toBe("via_orchestrator");
  });
});

describe("the recipient is looked up inside the sender's orchestrator", () => {
  test("by name or by id; not oneself; not another orchestrator's agent", () => {
    const service = serviceFor(makeMessagingHarness(), AGENT_TERMINAL);

    expect(service.recipient(LANE, "api")).toMatchObject({
      ok: true,
      value: { agentId: "ag-2" },
    });
    expect(service.recipient(LANE, "ag-2")).toMatchObject({
      ok: true,
      value: { name: "api" },
    });
    expect(service.recipient(LANE, "lane")).toMatchObject({
      ok: false,
      error: { code: "invalid_input" },
    });
    expect(service.recipient(LANE, "writer")).toMatchObject({
      ok: false,
      error: { code: "forbidden" },
    });
    expect(service.recipient(LANE, "ag-3")).toMatchObject({
      ok: false,
      error: { code: "forbidden" },
    });
  });

  test("orchestrator names the sender's own orchestrator, and the orchestrator cannot name itself", () => {
    const service = serviceFor(makeMessagingHarness(), AGENT_TERMINAL);

    expect(service.recipient(LANE, "orchestrator")).toEqual({
      ok: true,
      value: {
        orchestratorId: ORCH_ID,
        agentId: null,
        name: "billing",
        terminalId: ORCH_TERMINAL,
      },
    });
    expect(service.recipient(BILLING, "orchestrator")).toMatchObject({ ok: false });
  });
});

describe("a name a released agent once had", () => {
  test("goes to the live agent that took it; with none it is not found (released)", () => {
    const harness = makeMessagingHarness();
    const service = serviceFor(harness, AGENT_TERMINAL);
    new AppendService(harness.ctx).append(
      { type: "AgentReleased", agentId: "ag-2" },
      "test",
    );

    const gone = service.recipient(LANE, "api");
    new AppendService(harness.ctx).append(
      {
        type: "AgentAdopted",
        agentId: "ag-9",
        orchestratorId: ORCH_ID,
        name: "api",
        terminalId: "t-api2",
        startsAs: "working",
      },
      "test",
    );
    const taken = service.recipient(LANE, "api");

    expect(gone).toMatchObject({
      ok: false,
      error: {
        code: "not_found",
        message: expect.stringContaining("not found (released)"),
      },
    });
    expect(taken).toMatchObject({ ok: true, value: { agentId: "ag-9" } });
  });
});

describe("the user writing from Telegram", () => {
  test("to the orchestrator it is a wake from the user; to a live agent it is typed to it as the user's message", async () => {
    const harness = makeMessagingHarness();
    const service = serviceFor(harness, null);

    const toOrchestrator = service.sendFromPerson(ORCH_ID, null, "restart it");
    const toAgent = service.sendFromPerson(ORCH_ID, "ag-1", "keep this open");

    expect(toOrchestrator).toMatchObject({
      ok: true,
      value: { route: "orchestrator", to: "billing" },
    });
    expect(toAgent).toMatchObject({ ok: true, value: { route: "direct", to: "lane" } });
    expect(harness.wakes()).toEqual(["message | The user writes: restart it"]);
    harness.atRest(AGENT_TERMINAL);
    await harness.dispatch();
    expect(harness.messages.byId(toAgent.ok ? toAgent.value.id : "")).toMatchObject({
      fromName: "The user",
      toName: "lane",
      deliveredAt: expect.any(Number),
    });
  });

  test("an orchestrator that is closed, an agent that is gone, or an unknown orchestrator is refused", () => {
    const harness = makeMessagingHarness();
    const service = serviceFor(harness, null);
    new AppendService(harness.ctx).append(
      { type: "AgentReleased", agentId: "ag-2" },
      "test",
    );

    expect(service.sendFromPerson("or-none", null, "x")).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
    expect(service.sendFromPerson(ORCH_ID, "ag-2", "x")).toMatchObject({
      ok: false,
      error: { code: "conflict" },
    });
    new AppendService(harness.ctx).append(
      { type: "OrchestratorClosed", orchestratorId: ORCH_ID },
      "test",
    );
    expect(service.sendFromPerson(ORCH_ID, null, "x")).toMatchObject({ ok: false });
  });
});
