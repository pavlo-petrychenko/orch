import { hooks, operations } from "@/cli/registry.wiring.ts";
import type { Config } from "@/core/schemas/config.schema.ts";
import {
  HookAnswerSchema,
  HookEnvelopeSchema,
} from "@/core/schemas/hookEnvelope.schema.ts";
import type { AppContext, CallerIdentity } from "@/core/types/context.typedefs.ts";
import type { JsonRecord, JsonValue } from "@/core/types/json.typedefs.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { joinAbs, tryAbsPath } from "@/core/utils/paths.utils.ts";
import { createRegistry } from "@/core/utils/registry.utils.ts";
import type { ProcResult } from "@/gateways/process/process.typedefs.ts";
import { WORKTREE_POLL_MS } from "@/modules/agents/constants/agents.constants.ts";
import { WorktreeJobService } from "@/modules/agents/index.ts";
import { AgentRepository, ProjectionsRepository } from "@/modules/journal/index.ts";
import { NewOutputSchema } from "@/modules/orchestrators/index.ts";
import { DispatcherService } from "@/modules/outbox/index.ts";
import { TimerFiringService } from "@/modules/timers/index.ts";
import {
  type ClaudeFilesFake,
  makeClaudeFilesFake,
} from "@/testing/fakes/claudeFiles.fake.ts";
import { type ClockFake, makeClockFake } from "@/testing/fakes/clock.fake.ts";
import { FAKE_HOME } from "@/testing/fakes/env.fake.ts";
import { type FsFake, makeFsFake } from "@/testing/fakes/fs.fake.ts";
import { type GitFake, makeGitFake } from "@/testing/fakes/git.fake.ts";
import { type HerdrAppFake, makeHerdrAppFake } from "@/testing/fakes/herdrApp.fake.ts";
import { type HerdrCoreFake, makeHerdrCoreFake } from "@/testing/fakes/herdrCore.fake.ts";
import { makeProcFake, type ProcFake } from "@/testing/fakes/process.fake.ts";
import { makeSqliteMemory } from "@/testing/fakes/sqlite.fake.ts";
import { makeAppContext } from "@/testing/fixtures/appContext.fixture.ts";
import { configFrom, migrate, T0 } from "@/testing/fixtures/journal.fixture.ts";

export const WORKSPACE = joinAbs(FAKE_HOME, "ws");
export const REPO = joinAbs(WORKSPACE, "app");

/** A worktree command that has started and not ended yet. */
export type RunningJob = {
  readonly folder: string;
  readonly end: (result: ProcResult) => void;
};

export type LifecycleHarness = {
  readonly ctx: AppContext;
  readonly clock: ClockFake;
  readonly fs: FsFake;
  readonly git: GitFake;
  readonly proc: ProcFake;
  readonly herdrCore: HerdrCoreFake;
  readonly herdrApp: HerdrAppFake;
  readonly claudeFiles: ClaudeFilesFake;
  readonly agents: AgentRepository;
  readonly projections: ProjectionsRepository;
  /** Worktree commands started and not ended, while `holdJobs` is on. */
  readonly running: () => readonly RunningJob[];
  /** The most worktree commands that ran at the same time. */
  readonly peakJobs: () => number;
  readonly holdJobs: () => void;
  readonly call: (
    name: string,
    input: JsonValue,
    terminalId?: string | null,
  ) => Promise<Result<JsonValue, OperationError>>;
  readonly hook: (
    event: "SessionStart" | "UserPromptSubmit",
    payload: JsonRecord,
    terminalId: string,
  ) => Promise<void>;
  /** One pass of the outbox: starts due worktree jobs in the background. */
  readonly dispatch: () => Promise<void>;
  /** Waits for the running jobs, then a second later lets the outbox record them. */
  readonly settle: () => Promise<void>;
  readonly jobs: WorktreeJobService;
  readonly fireTimers: () => void;
  /** `orch new t1 --workspace <WORKSPACE>`; returns its terminal. */
  readonly newOrchestrator: (name?: string) => Promise<string>;
  /** Every wake raised so far, `reason | body`. */
  readonly wakes: () => readonly string[];
  /** An agent's SessionStart, as Claude Code fires it in the agent's terminal. */
  readonly sessionStart: (terminalId: string) => Promise<void>;
};

/** A daemon's context with every operation wired, a workspace holding one git repo,
 * and the worktree channel. The repo's worktree command makes its folder, as git
 * does; `holdJobs` keeps each command running until the test ends it. */
export function makeLifecycleHarness(config: Config = configFrom({})): LifecycleHarness {
  const database = migrate(makeSqliteMemory());
  const clock = makeClockFake(T0);
  const fs = makeFsFake();
  const git = makeGitFake();
  const herdrCore = makeHerdrCoreFake();
  const herdrApp = makeHerdrAppFake(herdrCore);
  const claudeFiles = makeClaudeFilesFake();
  const proc = makeProcFake();
  const running: RunningJob[] = [];
  let hold = false;
  let peak = 0;
  let active = 0;
  const finish = async (folder: string, result: ProcResult): Promise<ProcResult> => {
    active -= 1;
    const path = tryAbsPath(folder);
    if (result.exitCode === 0 && path !== null) await fs.mkdir(path);
    return result;
  };
  const run: ProcFake["run"] = async (command, args, options) => {
    await proc.run(command, args, options);
    const folder = args.at(-2) ?? "";
    active += 1;
    peak = Math.max(peak, active);
    if (!hold) return finish(folder, { stdout: "", stderr: "", exitCode: 0 });
    const { promise, resolve } = Promise.withResolvers<ProcResult>();
    const job: RunningJob = {
      folder,
      end: (result) => {
        running.splice(running.indexOf(job), 1);
        resolve(result);
      },
    };
    running.push(job);
    return finish(folder, await promise);
  };
  for (const folder of [WORKSPACE, REPO, joinAbs(REPO, ".git")]) void fs.mkdir(folder);
  const registry = createRegistry(operations, hooks);
  const ctx = makeAppContext(
    {
      clock,
      fs,
      git,
      herdrCore,
      herdrApp,
      claudeFiles,
      proc: { ...proc, run },
      openDatabase: () => database,
    },
    registry,
    config,
  );
  const timers = new TimerFiringService(ctx);
  const jobs = new WorktreeJobService(ctx);
  const dispatcher = new DispatcherService(ctx).use(new Map([["worktree_job", jobs]]));

  const call: LifecycleHarness["call"] = async (name, input, terminalId = null) => {
    const caller: CallerIdentity = {
      scope: terminalId === null ? "person" : "agent",
      terminalId,
    };
    const result = await registry.invokeOperation(
      { ...ctx, caller },
      { name, input, caller: caller.scope, surface: "rpc" },
    );
    timers.fireDue();
    return result;
  };

  const hook: LifecycleHarness["hook"] = async (event, payload, terminalId) => {
    const envelope = HookEnvelopeSchema.parse({
      event,
      terminalId,
      receivedAtMs: clock.nowMs(),
      payload: { hook_event_name: event, ...payload },
      replayed: false,
    });
    const answered = await registry.invokeHook(ctx, { event, payload: envelope });
    if (!answered.ok) throw new Error(answered.error.message);
    HookAnswerSchema.parse(answered.value);
  };

  return {
    ctx,
    clock,
    fs,
    git,
    proc,
    herdrCore,
    herdrApp,
    claudeFiles,
    agents: new AgentRepository(ctx),
    projections: new ProjectionsRepository(ctx),
    running: () => [...running],
    peakJobs: () => peak,
    holdJobs: () => {
      hold = true;
    },
    call,
    hook,
    dispatch: () => dispatcher.tick(),
    settle: async () => {
      await jobs.settled();
      clock.advanceMs(WORKTREE_POLL_MS);
      await dispatcher.tick();
    },
    jobs,
    fireTimers: () => timers.fireDue(),
    newOrchestrator: async (name = "t1") => {
      const created = await call("orchestrators.new", { name, workspace: WORKSPACE });
      if (!created.ok) throw new Error(created.error.message);
      return String(NewOutputSchema.parse(created.value).terminal);
    },
    wakes: () =>
      database
        .query<{ reason: string; body: string }>(
          "SELECT reason, body FROM wakes ORDER BY created_at, id",
          [],
        )
        .map((row) => `${row.reason} | ${row.body}`),
    sessionStart: (terminalId) =>
      hook(
        "SessionStart",
        { session_id: `session-of-${terminalId}`, source: "startup" },
        terminalId,
      ),
  };
}
