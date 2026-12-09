import { describe, expect, test } from "bun:test";

import type { DomainEvent } from "@/modules/journal/schemas/domainEvent.schema.ts";
import type { OutboxEffect } from "@/modules/journal/types/journal.typedefs.ts";
import { emptyState } from "@/modules/journal/utils/domainState.utils.ts";

import {
  deliveryRow,
  reduceGrantRecorded,
  reduceMessageDelivered,
  reduceMessageSent,
} from "./messaging.reducer.ts";

type Sent = Extract<DomainEvent, { type: "MessageSent" }>;

const NOW = 1_700_000_000_000;

function sent(overrides: Partial<Sent> = {}): Sent {
  return {
    type: "MessageSent",
    orchestratorId: "o1",
    route: "direct",
    fromAgentId: "a1",
    fromName: "lane",
    toAgentId: "a2",
    toName: "api",
    text: "the schema is ready",
    ...overrides,
  };
}

describe("a message", () => {
  test("is a row with an id from the event's sequence number, and a direct one is a delivery to make", () => {
    const result = reduceMessageSent(emptyState(), sent(), 41, NOW);

    expect(result.state.messages.get("ms-41")).toEqual({
      id: "ms-41",
      orchestratorId: "o1",
      kind: "message",
      route: "direct",
      fromAgentId: "a1",
      fromName: "lane",
      toAgentId: "a2",
      toName: "api",
      text: "the schema is ready",
      createdAt: NOW,
      deliveredAt: null,
      via: null,
    });
    expect(result.effects).toEqual([
      {
        kind: "outbox",
        channel: "deliver_message",
        target: "agent:a2",
        payload: { kind: "message", messageId: "ms-41" },
        nextAt: NOW,
      },
    ]);
  });

  test("one for the orchestrator, or only relayed, has no delivery: the orchestrator hears it as a wake", () => {
    for (const route of ["relay", "orchestrator"] as const) {
      const result = reduceMessageSent(
        emptyState(),
        sent({ route, toAgentId: route === "orchestrator" ? null : "a2" }),
        7,
        NOW,
      );

      expect(result.state.messages.get("ms-7")?.route).toBe(route);
      expect(result.effects).toEqual([]);
    }
  });

  test("is delivered once: the first delivery stands", () => {
    const born = reduceMessageSent(emptyState(), sent(), 1, NOW).state;

    const first = reduceMessageDelivered(
      born,
      { type: "MessageDelivered", messageId: "ms-1", via: "typed" },
      NOW + 5,
    );
    const second = reduceMessageDelivered(
      first.state,
      { type: "MessageDelivered", messageId: "ms-1", via: "stop" },
      NOW + 9,
    );

    expect(first.state.messages.get("ms-1")).toMatchObject({
      deliveredAt: NOW + 5,
      via: "typed",
    });
    expect(second.state).toBe(first.state);
  });

  test("an unknown one is not delivered", () => {
    const state = emptyState();

    const result = reduceMessageDelivered(
      state,
      { type: "MessageDelivered", messageId: "ms-9", via: "wait" },
      NOW,
    );

    expect(result.state).toBe(state);
  });

  test("a delivery row targets the agent", () => {
    const message = reduceMessageSent(emptyState(), sent(), 3, NOW).state.messages.get(
      "ms-3",
    );

    const row: OutboxEffect | null =
      message === undefined ? null : deliveryRow(message, NOW);

    expect(row).toMatchObject({ channel: "deliver_message", target: "agent:a2" });
  });
});

describe("a grant", () => {
  test("is a row that is never changed, with an id from the sequence number", () => {
    const result = reduceGrantRecorded(
      emptyState(),
      {
        type: "GrantRecorded",
        orchestratorId: "o1",
        agentId: "a1",
        agentName: "lane",
        what: "deploy to stage",
        scope: "api only",
        until: NOW + 1000,
      },
      12,
      NOW,
    );

    expect(result.state.grants.get("gr-12")).toEqual({
      id: "gr-12",
      orchestratorId: "o1",
      agentId: "a1",
      agentName: "lane",
      what: "deploy to stage",
      scope: "api only",
      until: NOW + 1000,
      createdAt: NOW,
    });
    expect(result.effects).toEqual([]);
  });
});
