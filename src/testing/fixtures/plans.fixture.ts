import type { Config } from "@/core/schemas/config.schema.ts";
import type { JsonRecord } from "@/core/types/json.typedefs.ts";
import { joinAbs } from "@/core/utils/paths.utils.ts";
import type { Gateways } from "@/gateways/gateways.typedefs.ts";
import type { PlanReviewRecord } from "@/gateways/planReviewApi/planReviewApi.typedefs.ts";
import { QueueEventRepository } from "@/modules/journal/index.ts";
import { PlanReconcileService, PlanTailService } from "@/modules/planReview/index.ts";
import {
  type ClaudeFilesFake,
  makeClaudeFilesFake,
} from "@/testing/fakes/claudeFiles.fake.ts";
import { FAKE_HOME } from "@/testing/fakes/env.fake.ts";
import {
  makePlanEventLogFake,
  type PlanEventLogFake,
} from "@/testing/fakes/planEventLog.fake.ts";
import {
  makePlanReviewApiFake,
  type PlanReviewApiFake,
} from "@/testing/fakes/planReviewApi.fake.ts";
import { configFrom } from "@/testing/fixtures/journal.fixture.ts";
import {
  AGENT_TERMINAL,
  makeSignalsHarness,
  type SignalsHarness,
} from "@/testing/fixtures/signals.fixture.ts";

/** Where the default config looks for plan review's log, under the fake home. */
export const PLAN_LOG = joinAbs(FAKE_HOME, ".agent-plan-review", "events.jsonl");

export type PlansHarness = SignalsHarness & {
  readonly log: PlanEventLogFake;
  readonly tail: PlanTailService;
  /** The agent's transcript, as Claude Code writes it under `~/.claude`. */
  readonly claudeFiles: ClaudeFilesFake;
  /** A session of the agent whose transcript holds these entries: its hooks name the
   * file, and the file serves them. */
  readonly transcript: (entries: readonly JsonRecord[]) => Promise<void>;
  /** The plan review server, with the reviews a test puts on it. */
  readonly api: PlanReviewApiFake;
  readonly reconcile: PlanReconcileService;
  /** Puts one review on the server: v1 of `p-aaaaaa` from the agent's terminal, pending,
   * unless the fields say otherwise. */
  readonly review: (fields?: Partial<PlanReviewRecord>) => PlanReviewRecord;
  readonly events: QueueEventRepository;
  /** Appends one line to the log, as agent-plan-review would write it. */
  readonly write: (type: string, fields?: JsonRecord) => void;
  /** One poll of the log. */
  readonly poll: () => Promise<void>;
  /** The plan events that are not finished, as `id state vN title`. */
  readonly open: () => readonly string[];
};

const AGENT_CWD = joinAbs(FAKE_HOME, "work");
const TRANSCRIPT = joinAbs(FAKE_HOME, ".claude", "projects", "work", "s1.jsonl");

const SUBMITTED: JsonRecord = {
  reviewId: "r1",
  planId: "p-aaaaaa",
  projectKey: "repo.p-aaaaaa",
  version: 1,
  terminal: AGENT_TERMINAL,
  cwd: "/work",
  title: "Ship it",
  ts: 1_700_000_000_000,
  url: "http://localhost:4620/?project=repo.p-aaaaaa&version=1&review=r1",
};

/** The signals harness (one orchestrator `billing`, one agent `lane` in `t-agent`) and a fake
 * plan event log. The log exists and the tail has done its first read, as in a daemon
 * that has been up a while: lines written from now on are new. */
export async function makePlansHarness(
  config: Config = configFrom({}),
  overrides: Partial<Gateways> = {},
): Promise<PlansHarness> {
  const log = makePlanEventLogFake();
  const api = makePlanReviewApiFake();
  const claudeFiles = makeClaudeFilesFake();
  const harness = makeSignalsHarness(config, {
    planEventLog: log,
    planReviewApi: api,
    claudeFiles,
    ...overrides,
  });
  log.append(PLAN_LOG, "");
  const tail = new PlanTailService(harness.ctx);
  const events = new QueueEventRepository(harness.ctx);
  const reconcile = new PlanReconcileService(harness.ctx);
  let created = 0;
  const review: PlansHarness["review"] = (fields = {}) => {
    created += 1;
    const record: PlanReviewRecord = {
      reviewId: `r${created}`,
      projectKey: "repo.p-aaaaaa",
      version: 1,
      status: "pending",
      terminal: AGENT_TERMINAL,
      cwd: "/work",
      createdAt: 1_700_000_000_000 + created * 1000,
      url: `http://localhost:4620/?project=repo.p-aaaaaa&version=${fields.version ?? 1}&review=r${created}`,
      reason: null,
      ...fields,
    };
    api.add(record);
    return record;
  };
  const transcript: PlansHarness["transcript"] = async (entries) => {
    claudeFiles.setSession(
      AGENT_CWD,
      {
        sessionId: "s1",
        transcriptPath: TRANSCRIPT,
        modifiedAtMs: harness.clock.nowMs(),
      },
      entries.map((line) => JSON.stringify(line)).join("\n"),
    );
    await harness.hook("SessionStart", { session_id: "s1", transcript_path: TRANSCRIPT });
  };
  const poll = () => tail.poll();
  const write: PlansHarness["write"] = (type, fields = {}) => {
    log.append(PLAN_LOG, `${JSON.stringify({ ...SUBMITTED, ...fields, type })}\n`);
  };
  const open: PlansHarness["open"] = () =>
    events
      .live(null)
      .filter((event) => event.kind === "plan_review")
      .map(
        (event) => `${event.id} ${event.state} v${event.plan?.version} ${event.title}`,
      );
  await poll();
  return {
    ...harness,
    log,
    tail,
    claudeFiles,
    transcript,
    api,
    reconcile,
    review,
    events,
    write,
    poll,
    open,
  };
}

/** Transcript entries as Claude Code writes them, at `at` (ms). */
export const entry = {
  /** A prompt a person or orch typed. */
  prompt: (at: number, text: string): JsonRecord => ({
    type: "user",
    timestamp: new Date(at).toISOString(),
    message: { role: "user", content: text },
  }),
  /** A call of a tool by the agent; the call is named by its time. */
  tool: (at: number, name: string, input: JsonRecord = {}): JsonRecord => ({
    type: "assistant",
    timestamp: new Date(at).toISOString(),
    message: {
      role: "assistant",
      content: [{ type: "tool_use", id: `tu-${at}`, name, input }],
    },
  }),
  /** What the tool called at `forToolAt` returned: a `user` line that no person typed. */
  result: (at: number, forToolAt: number = at, text = "ok"): JsonRecord => ({
    type: "user",
    timestamp: new Date(at).toISOString(),
    message: {
      role: "user",
      content: [{ type: "tool_result", tool_use_id: `tu-${forToolAt}`, content: text }],
    },
  }),
};

export const SUBMIT_TOOL = "mcp__agent-plan-review__plan_review_submit";
export const CHECK_TOOL = "mcp__agent-plan-review__plan_review_check";
