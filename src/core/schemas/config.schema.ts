import { z } from "zod";

import { LOG_LEVELS, MESSAGING_POLICIES } from "@/core/constants/protocol.constants.ts";

const positiveInt = z.number().int().positive();
const positive = z.number().positive();
const clockTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "expected HH:MM");

const LogSectionSchema = z.object({ level: z.enum(LOG_LEVELS).default("info") }).strict();

const HookSectionSchema = z
  .object({ socket_timeout_ms: positiveInt.default(300) })
  .strict();

const RpcSectionSchema = z
  .object({ call_timeout_ms: positiveInt.default(5000) })
  .strict();

const TimersSectionSchema = z.object({ tick_s: positive.default(5) }).strict();

const OutboxSectionSchema = z
  .object({ backoff_s: z.array(positive).min(1).default([5, 30, 120, 600]) })
  .strict();

const WakesSectionSchema = z
  .object({
    coalesce_s: z.number().nonnegative().default(5),
    resend_after_min: z.array(positive).default([2, 4]),
    telegram_after_min: positive.default(6),
    repeat_every_min: positive.default(15),
  })
  .strict()
  .superRefine((wakes, issue) => {
    const steps = [...wakes.resend_after_min, wakes.telegram_after_min];
    if (steps.some((step, index) => index > 0 && step <= (steps[index - 1] ?? 0))) {
      issue.addIssue({
        code: "custom",
        path: ["resend_after_min"],
        message: "resends must increase and come before telegram_after_min",
      });
    }
  });

const TelegramSectionSchema = z
  .object({
    chat_id: z.union([z.string().min(1), z.number().int()]).optional(),
    token_file: z.string().min(1).optional(),
    token_key: z.string().min(1).optional(),
    token_env: z.string().min(1).optional(),
    rate_per_second: positiveInt.default(1),
    rate_per_minute: positiveInt.default(20),
    p1_after_min: positive.default(15),
    p2_after_min: positive.default(120),
    p3_digest_at: clockTime.default("09:00"),
    max_pings: z.number().int().nonnegative().default(2),
    replies: z.boolean().default(true),
  })
  .strict();

const EventsSectionSchema = z
  .object({
    stale_general_h: positive.default(24),
    stale_other_h: positive.default(72),
    remove_after_h: positive.default(4),
    handed_back_wake_h: positive.default(24),
    permission_wait_s: positive.max(3000).default(600),
    wait_default_s: positive.default(1500),
    wait_max_s: positive.default(86_400),
  })
  .strict();

const ImagesSectionSchema = z
  .object({
    mermaid_command: z
      .array(z.string().min(1))
      .min(1)
      .default(["npx", "--no-install", "@mermaid-js/mermaid-cli"]),
    dot_path: z.string().min(1).default("dot"),
    render_timeout_s: positive.default(60),
  })
  .strict();

const AgentsSectionSchema = z
  .object({
    stall_min: positive.default(12),
    spawn_s: positive.default(120),
    expect_max_h: positive.default(24),
    person_active_min: positive.default(10),
    background_default_min: positive.default(30),
    extra_args: z.array(z.string().min(1)).default([]),
    worktree_parallel: positiveInt.default(3),
    worktree_timeout_min: positive.default(20),
  })
  .strict();

/** One orchestrator's own settings, a table named after it: `[orchestrators."billing"]`. */
const OrchestratorSchema = z
  .object({
    review_plans: z.boolean().default(false),
    messaging: z.enum(MESSAGING_POLICIES).default("via_orchestrator"),
  })
  .strict();

const OrchestratorsSectionSchema = z
  .object({
    claude: z.string().min(1).default("claude"),
    extra_args: z.array(z.string().min(1)).default([]),
    trust_wait_s: positive.default(30),
  })
  .catchall(OrchestratorSchema);

/** Locks agents take on shared resources: the longest a holder may ask to keep one. */
const LocksSectionSchema = z.object({ max_ttl_min: positive.default(120) }).strict();

/** Plans sent to agent-plan-review: where it logs them and where its server says which
 * port it listens on, how often to look at each, how long a
 * plan tool call may go unannounced, and how long an orchestrator that reviews first
 * holds a plan back from the person. */
const PlanReviewSectionSchema = z
  .object({
    events_file: z.string().min(1).default("~/.agent-plan-review/events.jsonl"),
    server_file: z.string().min(1).default("~/.agent-plan-review/server.json"),
    reconcile_s: positive.default(60),
    poll_s: positive.default(5),
    fallback_s: positive.default(10),
    orchestrator_review_min: positive.default(20),
    backfill_max_age_h: positive.default(24),
  })
  .strict();

/** One repository agents get worktrees of, keyed by its path. The templates take
 * `{branch} {folder} {base} {services} {name} {repo} {repo_parent} {repo_name}`. */
const RepoSchema = z
  .object({
    worktree: z.string().min(1).default("git worktree add -b {branch} {folder} {base}"),
    folder: z.string().min(1).default("{repo_parent}/{repo_name}-{name}"),
    base: z.string().min(1).default("HEAD"),
    services: z.string().default(""),
  })
  .strict();

/** A workspace id is typed in `orch new --workspace <id>`, so it is a lower-case word.
 * `other` is reserved: it always exists and means "no workspace". */
const WORKSPACE_ID = /^[a-z0-9][a-z0-9-]*$/;
export const OTHER_WORKSPACE_ID = "other";

/** One folder an orchestrator may work in. `label` is what the UI shows; it defaults to
 * the id. */
const WorkspaceSchema = z
  .object({ path: z.string().min(1), label: z.string().min(1).optional() })
  .strict();

const WorkspacesSectionSchema = z
  .record(
    z
      .string()
      .regex(WORKSPACE_ID, "lower-case letters, digits and '-' only")
      .refine((id) => id !== OTHER_WORKSPACE_ID, `"${OTHER_WORKSPACE_ID}" is reserved`),
    WorkspaceSchema,
  )
  .default({});

/** Who orch works for, as its texts name them: "ask Anna", "Anna's queue". The default
 * reads as a plain noun in the same places. */
export const DEFAULT_PERSON = "the user";

const PersonSectionSchema = z
  .object({ name: z.string().trim().min(1).max(60).default(DEFAULT_PERSON) })
  .strict();

const HerdrSectionSchema = z
  .object({
    socket: z.string().min(1).optional(),
    app: z.string().min(1).default("herdr-app"),
  })
  .strict();

/** `~/.orch/config.toml` as it is on disk, snake_case, with every default filled in.
 * `config_get` and `config_set` speak this shape; an unknown key is an error, so a typo
 * never silently does nothing. */
export const ConfigFileSchema = z
  .object({
    log: LogSectionSchema.prefault({}),
    hook: HookSectionSchema.prefault({}),
    rpc: RpcSectionSchema.prefault({}),
    timers: TimersSectionSchema.prefault({}),
    outbox: OutboxSectionSchema.prefault({}),
    wakes: WakesSectionSchema.prefault({}),
    telegram: TelegramSectionSchema.prefault({}),
    events: EventsSectionSchema.prefault({}),
    images: ImagesSectionSchema.prefault({}),
    agents: AgentsSectionSchema.prefault({}),
    orchestrators: OrchestratorsSectionSchema.prefault({}),
    locks: LocksSectionSchema.prefault({}),
    plan_review: PlanReviewSectionSchema.prefault({}),
    repos: z.record(z.string().min(1), RepoSchema).default({}),
    workspaces: WorkspacesSectionSchema,
    herdr: HerdrSectionSchema.prefault({}),
    person: PersonSectionSchema.prefault({}),
  })
  .strict();

export type ConfigFile = z.output<typeof ConfigFileSchema>;

const ORCHESTRATOR_KEYS: ReadonlySet<string> = new Set([
  "claude",
  "extra_args",
  "trust_wait_s",
]);

/** What each orchestrator's own table sets, by its name. */
function settingsByName(section: z.infer<typeof OrchestratorsSectionSchema>) {
  return Object.entries(section).flatMap(([name, value]) => {
    const parsed = ORCHESTRATOR_KEYS.has(name)
      ? null
      : OrchestratorSchema.safeParse(value);
    return parsed?.success === true ? [[name, parsed.data] as const] : [];
  });
}

/** The same file in code: camelCase, units kept in the names. */
export const ConfigSchema = ConfigFileSchema.transform((raw) => ({
  log: { level: raw.log.level },
  hook: { socketTimeoutMs: raw.hook.socket_timeout_ms },
  rpc: { callTimeoutMs: raw.rpc.call_timeout_ms },
  timers: { tickS: raw.timers.tick_s },
  outbox: { backoffS: raw.outbox.backoff_s },
  wakes: {
    coalesceS: raw.wakes.coalesce_s,
    resendAfterMin: raw.wakes.resend_after_min,
    telegramAfterMin: raw.wakes.telegram_after_min,
    repeatEveryMin: raw.wakes.repeat_every_min,
  },
  telegram: {
    chatId: raw.telegram.chat_id === undefined ? null : String(raw.telegram.chat_id),
    tokenFile: raw.telegram.token_file ?? null,
    tokenKey: raw.telegram.token_key ?? null,
    tokenEnv: raw.telegram.token_env ?? null,
    ratePerSecond: raw.telegram.rate_per_second,
    ratePerMinute: raw.telegram.rate_per_minute,
    p1AfterMin: raw.telegram.p1_after_min,
    p2AfterMin: raw.telegram.p2_after_min,
    p3DigestAt: raw.telegram.p3_digest_at,
    maxPings: raw.telegram.max_pings,
    replies: raw.telegram.replies,
  },
  events: {
    staleGeneralH: raw.events.stale_general_h,
    staleOtherH: raw.events.stale_other_h,
    removeAfterH: raw.events.remove_after_h,
    handedBackWakeH: raw.events.handed_back_wake_h,
    permissionWaitS: raw.events.permission_wait_s,
    waitDefaultS: raw.events.wait_default_s,
    waitMaxS: raw.events.wait_max_s,
  },
  images: {
    mermaidCommand: raw.images.mermaid_command,
    dotPath: raw.images.dot_path,
    renderTimeoutS: raw.images.render_timeout_s,
  },
  agents: {
    stallMin: raw.agents.stall_min,
    spawnS: raw.agents.spawn_s,
    expectMaxH: raw.agents.expect_max_h,
    personActiveMin: raw.agents.person_active_min,
    backgroundDefaultMin: raw.agents.background_default_min,
    extraArgs: raw.agents.extra_args,
    worktreeParallel: raw.agents.worktree_parallel,
    worktreeTimeoutMin: raw.agents.worktree_timeout_min,
  },
  orchestrators: {
    claude: raw.orchestrators.claude,
    extraArgs: raw.orchestrators.extra_args,
    trustWaitS: raw.orchestrators.trust_wait_s,
    reviewPlans: Object.fromEntries(
      settingsByName(raw.orchestrators).map(([name, own]) => [name, own.review_plans]),
    ),
    messaging: Object.fromEntries(
      settingsByName(raw.orchestrators).map(([name, own]) => [name, own.messaging]),
    ),
  },
  locks: { maxTtlMin: raw.locks.max_ttl_min },
  planReview: {
    eventsFile: raw.plan_review.events_file,
    serverFile: raw.plan_review.server_file,
    reconcileS: raw.plan_review.reconcile_s,
    pollS: raw.plan_review.poll_s,
    fallbackS: raw.plan_review.fallback_s,
    orchestratorReviewMin: raw.plan_review.orchestrator_review_min,
    backfillMaxAgeH: raw.plan_review.backfill_max_age_h,
  },
  repos: raw.repos,
  workspaces: Object.entries(raw.workspaces).map(([id, workspace]) => ({
    id,
    label: workspace.label ?? id,
    path: workspace.path,
  })),
  herdr: { socket: raw.herdr.socket ?? null, app: raw.herdr.app },
  person: {
    name: raw.person.name,
    nameAtStart: raw.person.name.charAt(0).toUpperCase() + raw.person.name.slice(1),
  },
}));

export type RepoConfig = z.output<typeof RepoSchema>;

export type Config = z.output<typeof ConfigSchema>;

export type PersonConfig = Config["person"];
