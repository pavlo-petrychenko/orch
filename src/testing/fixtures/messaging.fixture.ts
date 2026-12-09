import type { Config } from "@/core/schemas/config.schema.ts";
import { EventDeliveryService } from "@/modules/events/index.ts";
import {
  AgentRepository,
  AppendService,
  ProjectionsRepository,
  GrantRepository,
  MessageRepository,
  ResourceLockRepository,
} from "@/modules/journal/index.ts";
import { type ChannelHandler, DispatcherService } from "@/modules/outbox/index.ts";
import { configFrom } from "@/testing/fixtures/journal.fixture.ts";
import {
  AGENT_ID,
  AGENT_TERMINAL,
  makeSignalsHarness,
  ORCH_ID,
  ORCH_TERMINAL,
  type SignalsHarness,
} from "@/testing/fixtures/signals.fixture.ts";

export const API_ID = "ag-2";
export const API_TERMINAL = "t-api";
export const OTHER_ORCH_ID = "or-2";
export const OTHER_ORCH_TERMINAL = "t-orch2";
export const WRITER_ID = "ag-3";
export const WRITER_TERMINAL = "t-writer";

export { AGENT_ID, AGENT_TERMINAL, ORCH_ID, ORCH_TERMINAL };

export type MessagingHarness = SignalsHarness & {
  /** Delivers every due `deliver_message` row, as the daemon's loop would. */
  readonly dispatch: () => Promise<void>;
  readonly messages: MessageRepository;
  readonly grants: GrantRepository;
  readonly locks: ResourceLockRepository;
  readonly agents: AgentRepository;
  readonly projections: ProjectionsRepository;
  /** The terminal's session finished its turn and waits for input. */
  readonly atRest: (terminalId: string) => void;
};

/** The signals harness (orchestrator `billing` in `t-orch` with agent `lane` in `t-agent`)
 * plus a second agent `api` of the same orchestrator, and a second orchestrator `docs`
 * with its own agent `writer`. Every terminal is at rest, so a delivery can be typed. */
export function makeMessagingHarness(config: Config = configFrom({})): MessagingHarness {
  const harness = makeSignalsHarness(config);
  const appender = new AppendService(harness.ctx);
  appender.append(
    {
      type: "AgentAdopted",
      agentId: API_ID,
      orchestratorId: ORCH_ID,
      name: "api",
      terminalId: API_TERMINAL,
      startsAs: "working",
    },
    "test",
  );
  appender.append(
    {
      type: "OrchestratorRegistered",
      orchestratorId: OTHER_ORCH_ID,
      name: "docs",
      terminalId: OTHER_ORCH_TERMINAL,
    },
    "test",
  );
  appender.append(
    {
      type: "AgentAdopted",
      agentId: WRITER_ID,
      orchestratorId: OTHER_ORCH_ID,
      name: "writer",
      terminalId: WRITER_TERMINAL,
      startsAs: "working",
    },
    "test",
  );
  for (const terminalId of [
    ORCH_TERMINAL,
    AGENT_TERMINAL,
    API_TERMINAL,
    OTHER_ORCH_TERMINAL,
    WRITER_TERMINAL,
  ]) {
    harness.herdrCore.setStatus(terminalId, "done");
  }
  const dispatcher = new DispatcherService(harness.ctx).use(
    new Map<string, ChannelHandler>([
      ["deliver_message", new EventDeliveryService(harness.ctx)],
    ]),
  );
  return {
    ...harness,
    dispatch: async () => {
      await dispatcher.dispatchDue();
    },
    messages: new MessageRepository(harness.ctx),
    grants: new GrantRepository(harness.ctx),
    locks: new ResourceLockRepository(harness.ctx),
    agents: new AgentRepository(harness.ctx),
    projections: new ProjectionsRepository(harness.ctx),
    atRest: (terminalId) => {
      appender.append({ type: "TerminalAtRest", terminalId }, "test");
    },
  };
}
