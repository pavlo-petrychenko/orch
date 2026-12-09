import { hooks, operations } from "@/cli/registry.wiring.ts";
import type { Config } from "@/core/schemas/config.schema.ts";
import {
  type HookEnvelope,
  HookAnswerSchema,
  HookEnvelopeSchema,
} from "@/core/schemas/hookEnvelope.schema.ts";
import type { AppContext, CallerIdentity } from "@/core/types/context.typedefs.ts";
import type { JsonRecord, JsonValue } from "@/core/types/json.typedefs.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { createRegistry } from "@/core/utils/registry.utils.ts";
import type { Gateways } from "@/gateways/gateways.typedefs.ts";
import type { Sqlite } from "@/gateways/sqlite/sqlite.typedefs.ts";
import { AgentRepository, AppendService } from "@/modules/journal/index.ts";
import { TimerFiringService } from "@/modules/timers/index.ts";
import { type ClockFake, makeClockFake } from "@/testing/fakes/clock.fake.ts";
import { type HerdrCoreFake, makeHerdrCoreFake } from "@/testing/fakes/herdrCore.fake.ts";
import { makeSqliteMemory } from "@/testing/fakes/sqlite.fake.ts";
import { makeAppContext } from "@/testing/fixtures/appContext.fixture.ts";
import { configFrom, migrate, T0 } from "@/testing/fixtures/journal.fixture.ts";
import { SPIKE_SESSION } from "@/testing/fixtures/spikeSession.fixture.ts";

type HookEvent = HookEnvelope["event"];

export const ORCH_TERMINAL = "t-orch";
export const AGENT_TERMINAL = "t-agent";
export const ORCH_ID = "or-1";
export const AGENT_ID = "ag-1";

/** One hook call as Claude Code made it: when (ms from the session start), which
 * event, and its payload. */
export type RecordedHook = {
  readonly atMs: number;
  readonly event: HookEvent;
  readonly payload: JsonRecord;
};

/** A recorded Claude session by name. */
export function recordedSession(name: "spikeSession"): readonly RecordedHook[] {
  const sessions = { spikeSession: SPIKE_SESSION };
  return sessions[name];
}

export type SignalsHarness = {
  readonly ctx: AppContext;
  readonly database: Sqlite;
  readonly clock: ClockFake;
  readonly herdrCore: HerdrCoreFake;
  /** Fires one hook from a terminal; returns what `orch hook` would print, or null. */
  readonly hook: (
    event: HookEvent,
    payload: JsonRecord,
    terminalId?: string,
    replayed?: boolean,
  ) => Promise<JsonValue | null>;
  /** Fires a hook that blocks for a person (a permission prompt) and returns once it
   * has run as far as it can without an answer; `answer` settles when the hook does. */
  readonly startHook: (
    event: HookEvent,
    payload: JsonRecord,
    terminalId?: string,
  ) => Promise<{ readonly answer: Promise<JsonValue | null> }>;
  /** Runs an operation as a caller in a terminal (an MCP tool call, a CLI command). */
  readonly call: (
    name: string,
    input: JsonValue,
    terminalId: string | null,
  ) => Promise<Result<JsonValue, OperationError>>;
  readonly agentState: () => string | undefined;
  /** Every wake raised so far, open or acked: `reason | body`. */
  readonly wakes: () => readonly string[];
};

/** A daemon's context with every operation and hook wired, one orchestrator in
 * `t-orch` and one agent adopted for it in `t-agent`. Due timers fire after each
 * hook, as the daemon's loop would. */
export function makeSignalsHarness(
  config: Config = configFrom({}),
  overrides: Partial<Gateways> = {},
): SignalsHarness {
  const database = migrate(makeSqliteMemory());
  const clock = makeClockFake(T0);
  const herdrCore = makeHerdrCoreFake();
  const registry = createRegistry(operations, hooks);
  const ctx = makeAppContext(
    { clock, herdrCore, openDatabase: () => database, ...overrides },
    registry,
    config,
  );
  const appender = new AppendService(ctx);
  appender.append(
    {
      type: "OrchestratorRegistered",
      orchestratorId: ORCH_ID,
      name: "billing",
      terminalId: ORCH_TERMINAL,
    },
    "test",
  );
  appender.append(
    {
      type: "AgentAdopted",
      agentId: AGENT_ID,
      orchestratorId: ORCH_ID,
      name: "lane",
      terminalId: AGENT_TERMINAL,
      startsAs: "working",
    },
    "test",
  );
  const timers = new TimerFiringService(ctx);
  const agents = new AgentRepository(ctx);

  const hook: SignalsHarness["hook"] = async (
    event,
    payload,
    terminalId = AGENT_TERMINAL,
    replayed = false,
  ) => {
    const envelope = HookEnvelopeSchema.parse({
      event,
      terminalId,
      receivedAtMs: clock.nowMs(),
      payload: { hook_event_name: event, ...payload },
      replayed,
    });
    const answered = await registry.invokeHook(ctx, { event, payload: envelope });
    timers.fireDue();
    if (!answered.ok) throw new Error(answered.error.message);
    return HookAnswerSchema.parse(answered.value).claude;
  };

  const startHook: SignalsHarness["startHook"] = async (event, payload, terminalId) => {
    const answer = hook(event, payload, terminalId);
    await Bun.sleep(0);
    return { answer };
  };

  const call: SignalsHarness["call"] = async (name, input, terminalId) => {
    const caller: CallerIdentity = {
      scope: terminalId === null ? "person" : "agent",
      terminalId,
    };
    const result = await registry.invokeOperation(
      { ...ctx, caller },
      {
        name,
        input,
        caller: caller.scope,
        surface: "rpc",
      },
    );
    timers.fireDue();
    return result;
  };

  const wakes = () =>
    database
      .query<{ reason: string; body: string }>(
        "SELECT reason, body FROM wakes ORDER BY created_at, id",
        [],
      )
      .map((row) => `${row.reason} | ${row.body}`);

  return {
    ctx,
    database,
    clock,
    herdrCore,
    hook,
    startHook,
    call,
    agentState: () => agents.byId(AGENT_ID)?.state,
    wakes,
  };
}
