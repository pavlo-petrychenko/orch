import { describe, expect, test } from "bun:test";

import { defaultConfig, parseConfigToml } from "./config.utils.ts";

describe("parseConfigToml", () => {
  test("an empty file yields the defaults", () => {
    expect(parseConfigToml("")).toEqual({ ok: true, value: defaultConfig() });
    expect(defaultConfig()).toEqual({
      log: { level: "info" },
      hook: { socketTimeoutMs: 300 },
      rpc: { callTimeoutMs: 5000 },
      timers: { tickS: 5 },
      outbox: { backoffS: [5, 30, 120, 600] },
      wakes: {
        coalesceS: 5,
        resendAfterMin: [2, 4],
        telegramAfterMin: 6,
        repeatEveryMin: 15,
      },
      telegram: {
        chatId: null,
        tokenFile: null,
        tokenKey: null,
        tokenEnv: null,
        ratePerSecond: 1,
        ratePerMinute: 20,
        p1AfterMin: 15,
        p2AfterMin: 120,
        p3DigestAt: "09:00",
        maxPings: 2,
        replies: true,
      },
      events: {
        staleGeneralH: 24,
        staleOtherH: 72,
        removeAfterH: 4,
        handedBackWakeH: 24,
        permissionWaitS: 600,
        waitDefaultS: 1500,
        waitMaxS: 86_400,
      },
      images: {
        mermaidCommand: ["npx", "--no-install", "@mermaid-js/mermaid-cli"],
        dotPath: "dot",
        renderTimeoutS: 60,
      },
      agents: {
        stallMin: 12,
        spawnS: 120,
        expectMaxH: 24,
        personActiveMin: 10,
        backgroundDefaultMin: 30,
        extraArgs: [],
        worktreeParallel: 3,
        worktreeTimeoutMin: 20,
      },
      orchestrators: {
        claude: "claude",
        extraArgs: [],
        trustWaitS: 30,
        reviewPlans: {},
        messaging: {},
      },
      locks: { maxTtlMin: 120 },
      planReview: {
        eventsFile: "~/.agent-plan-review/events.jsonl",
        serverFile: "~/.agent-plan-review/server.json",
        reconcileS: 60,
        pollS: 5,
        fallbackS: 10,
        orchestratorReviewMin: 20,
        backfillMaxAgeH: 24,
      },
      repos: {},
      workspaces: [],
      herdr: { socket: null, app: "herdr-app" },
      person: { name: "the user", nameAtStart: "The user" },
    });
  });

  test("a person's name is what texts call them, capitalised at a sentence start", () => {
    const result = parseConfigToml('[person]\nname = "anna"\n');

    expect(result.ok ? result.value.person : null).toEqual({
      name: "anna",
      nameAtStart: "Anna",
    });
    expect(parseConfigToml('[person]\nname = "  "\n').ok).toBe(false);
  });

  test("a workspaces table lists the workspaces, and a label defaults to the id", () => {
    const result = parseConfigToml(
      '[workspaces.work]\npath = "~/work"\n[workspaces.side]\npath = "/s"\nlabel = "Side projects"\n',
    );

    expect(result.ok ? result.value.workspaces : null).toEqual([
      { id: "work", label: "work", path: "~/work" },
      { id: "side", label: "Side projects", path: "/s" },
    ]);
  });

  test("the workspace id other is reserved, and an id is a lower-case word", () => {
    expect(parseConfigToml('[workspaces.other]\npath = "/x"\n').ok).toBe(false);
    expect(parseConfigToml('[workspaces."My Work"]\npath = "/x"\n').ok).toBe(false);
    expect(parseConfigToml("[workspaces.work]\n").ok).toBe(false);
  });

  test("snake_case keys on disk become camelCase in code", () => {
    const result = parseConfigToml(
      '[log]\nlevel = "debug"\n[hook]\nsocket_timeout_ms = 50\n',
    );
    expect(result).toEqual({
      ok: true,
      value: {
        ...defaultConfig(),
        log: { level: "debug" },
        hook: { socketTimeoutMs: 50 },
      },
    });
  });

  test("plan review by an orchestrator is off unless its own table turns it on", () => {
    const result = parseConfigToml(
      '[orchestrators]\nclaude = "c"\n[orchestrators."billing"]\nreview_plans = true\n[orchestrators."docs"]\n',
    );

    expect(result.ok ? result.value.orchestrators : null).toEqual({
      claude: "c",
      extraArgs: [],
      trustWaitS: 30,
      reviewPlans: { billing: true, docs: false },
      messaging: { billing: "via_orchestrator", docs: "via_orchestrator" },
    });
  });

  test("agents message through the orchestrator unless its own table says direct", () => {
    const result = parseConfigToml(
      '[orchestrators."billing"]\nmessaging = "direct"\n[orchestrators."docs"]\nmessaging = "via_orchestrator"\n',
    );

    expect(result.ok ? result.value.orchestrators.messaging : null).toEqual({
      billing: "direct",
      docs: "via_orchestrator",
    });
    expect(parseConfigToml('[orchestrators."billing"]\nmessaging = "off"\n').ok).toBe(
      false,
    );
  });

  test("the longest lock a holder may ask for is set in the locks section", () => {
    const result = parseConfigToml("[locks]\nmax_ttl_min = 45\n");

    expect(result.ok ? result.value.locks : null).toEqual({ maxTtlMin: 45 });
  });

  test("an orchestrator table with an unknown key, or a stray orchestrators key, is refused", () => {
    expect(parseConfigToml('[orchestrators."billing"]\nreview_plan = true\n').ok).toBe(
      false,
    );
    expect(parseConfigToml("[orchestrators]\ntrust_wait = 5\n").ok).toBe(false);
  });

  test("the plan_review section sets where the log and the server are and the waits", () => {
    const result = parseConfigToml(
      '[plan_review]\nevents_file = "/tmp/e.jsonl"\nserver_file = "/tmp/s.json"\nreconcile_s = 30\npoll_s = 1\nfallback_s = 3\norchestrator_review_min = 5\nbackfill_max_age_h = 6\n',
    );

    expect(result.ok ? result.value.planReview : null).toEqual({
      eventsFile: "/tmp/e.jsonl",
      serverFile: "/tmp/s.json",
      reconcileS: 30,
      pollS: 1,
      fallbackS: 3,
      orchestratorReviewMin: 5,
      backfillMaxAgeH: 6,
    });
    expect(parseConfigToml("[plan_review]\npoll = 1\n").ok).toBe(false);
  });

  test("the telegram section takes a numeric chat id and the token source", () => {
    const result = parseConfigToml(
      '[telegram]\nchat_id = 123456789\ntoken_file = "~/.orch/telegram.token"\n',
    );
    expect(result.ok ? result.value.telegram : null).toMatchObject({
      chatId: "123456789",
      tokenFile: "~/.orch/telegram.token",
      tokenEnv: null,
    });
  });

  test("replies are on by default and can be turned off", () => {
    const off = parseConfigToml("[telegram]\nreplies = false\n");
    expect(defaultConfig().telegram.replies).toBe(true);
    expect(off.ok ? off.value.telegram.replies : null).toBe(false);
    expect(parseConfigToml('[telegram]\nreplies = "no"\n').ok).toBe(false);
  });

  test("resends must increase and come before the telegram ping", () => {
    const result = parseConfigToml("[wakes]\nresend_after_min = [4, 2]\n");
    expect(result.ok ? "" : result.error).toContain("wakes.resend_after_min");
    expect(parseConfigToml("[wakes]\nresend_after_min = [2, 7]\n").ok).toBe(false);
  });

  test("a repo takes its worktree command and folder, with defaults for the rest", () => {
    const result = parseConfigToml(
      '[repos."~/code/acme/website"]\nworktree = "make worktree branch={branch}"\n',
    );
    expect(result.ok ? result.value.repos : null).toEqual({
      "~/code/acme/website": {
        worktree: "make worktree branch={branch}",
        folder: "{repo_parent}/{repo_name}-{name}",
        base: "HEAD",
        services: "",
      },
    });
  });

  test("an unknown key is an error, not silently ignored", () => {
    const result = parseConfigToml("[hok]\nx = 1\n");
    expect(result.ok).toBe(false);
  });

  test("a bad value names the key", () => {
    const result = parseConfigToml('[log]\nlevel = "loud"\n');
    expect(result.ok).toBe(false);
    expect(result.ok ? "" : result.error).toContain("log.level");
  });

  test("broken TOML reports the syntax error", () => {
    const result = parseConfigToml("[log\n");
    expect(result.ok).toBe(false);
    expect(result.ok ? "" : result.error).toContain("invalid TOML");
  });
});
