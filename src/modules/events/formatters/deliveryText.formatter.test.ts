import { describe, expect, test } from "bun:test";

import type { AskMessage, QueueEvent } from "@/modules/journal/index.ts";
import { configFrom } from "@/testing/fixtures/journal.fixture.ts";

import {
  formatAnswerDelivery,
  formatAskDelivery,
  formatAskWake,
  formatExpiryDelivery,
} from "./deliveryText.formatter.ts";

const ANNA = configFrom({ person: { name: "Anna" } }).person;
const UNNAMED = configFrom({}).person;

const EVENT: QueueEvent = {
  id: "ev_1",
  kind: "question",
  priority: 1,
  title: "Which\ndatabase?",
  line: "",
  blocks: [
    {
      type: "options",
      items: [
        { key: "A", label: "Postgres", detail: "d" },
        { key: "B", label: "Mongo", detail: "d" },
      ],
    },
  ],
  orchestratorId: "o1",
  agentId: "a1",
  terminalId: "t1",
  createdBy: "agent",
  dedupeKey: null,
  permission: null,
  plan: null,
  state: "answered",
  version: 2,
  snoozedUntil: null,
  staleAt: null,
  staleRemoveAt: null,
  answer: null,
  resolution: null,
  asks: [],
  pings: 0,
  lastPingAt: null,
  touchedAt: 0,
  createdAt: 0,
  updatedAt: 0,
};

function answered(
  action: string,
  fields: { option?: string; text?: string; by?: "person" | "orchestrator" } = {},
): QueueEvent {
  return {
    ...EVENT,
    answer: {
      action,
      option: fields.option ?? null,
      text: fields.text ?? null,
      by: fields.by ?? "person",
      at: 1,
      deliveredAt: null,
      via: null,
    },
  };
}

describe("answer delivery text", () => {
  test.each([
    [
      answered("option", { option: "B" }),
      'orch: Anna answered event ev_1 ("Which database?"): chose B (Mongo). Carry on from there.',
    ],
    [
      answered("option", { option: "A", text: "but keep\nthe index" }),
      'orch: Anna answered event ev_1 ("Which database?"): chose A (Postgres): but keep the index. Carry on from there.',
    ],
    [
      answered("text", { text: "use C" }),
      'orch: Anna answered event ev_1 ("Which database?"): answered: use C. Carry on from there.',
    ],
    [
      answered("approve"),
      'orch: Anna answered event ev_1 ("Which database?"): approved it. Carry on from there.',
    ],
    [
      answered("changes", { text: "rename it" }),
      'orch: Anna answered event ev_1 ("Which database?"): asks for changes: rename it. Carry on from there.',
    ],
    [
      answered("done"),
      'orch: Anna answered event ev_1 ("Which database?"): did it. Carry on from there.',
    ],
    [
      answered("cannot", { text: "no access" }),
      'orch: Anna answered event ev_1 ("Which database?"): cannot do it: no access. Carry on from there.',
    ],
    [
      answered("cannot"),
      'orch: Anna answered event ev_1 ("Which database?"): cannot do it. Carry on from there.',
    ],
    [
      answered("ok", { by: "orchestrator" }),
      'orch: your orchestrator answered event ev_1 ("Which database?"): read it. Carry on from there.',
    ],
    [
      answered("option", { option: "Z" }),
      'orch: Anna answered event ev_1 ("Which database?"): chose Z. Carry on from there.',
    ],
  ])("golden: one line, no newline", (event, text) => {
    expect(formatAnswerDelivery(event, ANNA)).toBe(text);
    expect(text).not.toContain("\n");
  });

  test("an event with no answer still reads as an answer", () => {
    expect(formatAnswerDelivery(EVENT, ANNA)).toBe(
      'orch: Anna answered event ev_1 ("Which database?"): answered. Carry on from there.',
    );
  });
});

describe("ask delivery text", () => {
  const ask: AskMessage = {
    id: "m1",
    from: "person",
    to: "agent",
    text: "why not C?\nit is cheaper",
    at: 1,
    deliveredAt: null,
  };

  test("golden: names who asks and how to reply, and says the event stays open", () => {
    expect(formatAskDelivery(EVENT, ask, "/Users/p/.orch/bin/orch", ANNA)).toBe(
      'orch: Anna asks on event ev_1 ("Which database?"): why not C? it is cheaper Reply by calling orch_event_ask_reply {"id": "ev_1", "text": "..."}, or run in Bash: /Users/p/.orch/bin/orch ask-reply ev_1 "..." The event stays open.',
    );
    expect(
      formatAskDelivery(EVENT, { ...ask, from: "orchestrator" }, "/opt/orch", ANNA),
    ).toContain("your orchestrator asks");
  });

  test("golden: the wake for an Ask on a gone agent's event names the agent and how it left", () => {
    expect(formatAskWake(EVENT, ask, "lane", "released", "/opt/orch", ANNA)).toBe(
      'Anna asks on ev_1 (lane, released): why not C? it is cheaper Event: "Which database?". Reply by calling orch_event_ask_reply {"id": "ev_1", "text": "..."}, or run in Bash: /opt/orch ask-reply ev_1 "..." The event stays open.',
    );
  });

  test("the default name starts a sentence with a capital", () => {
    expect(
      formatAskWake(
        { ...EVENT, state: "handed_back" },
        ask,
        "lane",
        "lost",
        "/opt/orch",
        UNNAMED,
      ),
    ).toStartWith("The user asks on ev_1");
    expect(
      formatAskWake(
        { ...EVENT, state: "handed_back" },
        ask,
        "lane",
        "lost",
        "/opt/orch",
        UNNAMED,
      ),
    ).toContain(
      "The user says this needs work first. The event is handed back to you: it no longer waits on the user.",
    );
  });
});

test("golden: a removed event tells its owner to decide alone or raise it again", () => {
  expect(formatExpiryDelivery(EVENT, ANNA)).toBe(
    'orch: event ev_1 ("Which database?") was removed because Anna did not answer in time. Decide yourself, or raise it again if it still matters.',
  );
});
