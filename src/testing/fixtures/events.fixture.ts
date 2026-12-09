import type { Config } from "@/core/schemas/config.schema.ts";
import { JsonRecordSchema } from "@/core/schemas/json.schema.ts";
import type { JsonRecord, JsonValue } from "@/core/types/json.typedefs.ts";
import type { Gateways } from "@/gateways/gateways.typedefs.ts";
import { QueueEventRepository } from "@/modules/journal/index.ts";
import { configFrom } from "@/testing/fixtures/journal.fixture.ts";
import {
  AGENT_TERMINAL,
  makeSignalsHarness,
  type SignalsHarness,
} from "@/testing/fixtures/signals.fixture.ts";

export const QUESTION_BLOCKS: readonly JsonRecord[] = [
  {
    type: "text",
    text: "Two stores fit; the migration cannot start before this is decided.",
  },
  {
    type: "options",
    items: [
      { key: "A", label: "SQLite", detail: "no new service", rec: true },
      { key: "B", label: "Postgres", detail: "one more service to run" },
    ],
  },
];

export const PERSON_TERMINAL = null;

export type EventsHarness = SignalsHarness & {
  /** Raises an event as the agent in `t-agent`; returns its id. */
  readonly raise: (input?: JsonRecord) => Promise<string>;
  readonly events: QueueEventRepository;
};

/** The signals harness plus a helper that raises a valid question the way an MCP tool
 * call would. */
export function makeEventsHarness(
  config: Config = configFrom({}),
  overrides: Partial<Gateways> = {},
): EventsHarness {
  const harness = makeSignalsHarness(config, overrides);
  const raise = async (input: JsonRecord = {}): Promise<string> => {
    const body: JsonRecord = {
      kind: "question",
      title: "Which database?",
      blocks: QUESTION_BLOCKS,
      ...input,
    };
    const created = await harness.call("events.create", body, AGENT_TERMINAL);
    return String(recordOf(created)["id"]);
  };
  return { ...harness, raise, events: new QueueEventRepository(harness.ctx) };
}

/** The record an operation returned, or a thrown error that says what it returned
 * instead, so a failing test names the cause. */
export function recordOf(result: {
  readonly ok: boolean;
  readonly value?: JsonValue;
  readonly error?: { readonly message: string };
}): JsonRecord {
  if (!result.ok) throw new Error(result.error?.message ?? "the operation failed");
  return JsonRecordSchema.parse(result.value);
}
