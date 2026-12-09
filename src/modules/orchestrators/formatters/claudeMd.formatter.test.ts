import { expect, test } from "bun:test";

import { configFrom } from "@/testing/fixtures/journal.fixture.ts";

import { formatOrchestratorClaudeMd } from "./claudeMd.formatter.ts";

const FACTS = {
  name: "acme",
  home: "/Users/p/.orch/orchestrators/acme",
  workspace: "/Users/p/code/acme",
  scope: ["/Users/p/code/personal/orch"],
  resendAfterMin: [2, 4],
  telegramAfterMin: 6,
  handedBackWakeH: 24,
  person: configFrom({ person: { name: "Anna" } }).person,
};

test("golden: the role file names the orchestrator, its folders, the wake rules and the tools", () => {
  const text = formatOrchestratorClaudeMd(FACTS);

  expect(text.split("\n").slice(0, 9)).toEqual([
    '# Orchestrator "acme"',
    "",
    `You are the orchestrator "acme", working for Anna. Anna is the user: orch's tool descriptions say "the user". You manage agents: separate Claude Code sessions, each in its own Herdr terminal and git worktree. You do not do their work yourself; small fact lookups you do yourself.`,
    "",
    "## Where you are",
    "- You work in `/Users/p/code/acme`; its CLAUDE.md files and rules apply to you.",
    "- Your home is `/Users/p/.orch/orchestrators/acme`: this file, `notes/` (your own memory) and `todo.md` (your to-do list). Keep both current: they are your memory across restarts.",
    "- Agents may be spawned in repos inside `/Users/p/code/acme`, `/Users/p/code/personal/orch`.",
    "",
  ]);
  expect(text).toContain(
    "Unacked wakes are re-sent at 2 and 4 min; at 6 min Anna gets Telegram",
  );
  for (const tool of [
    "orch_status",
    "agent_spawn",
    "agent_resume",
    "agent_close",
    "agent_release",
    "agent_message",
    "orch_grant_record",
    "orch_lock_acquire",
    "orch_wake_ack",
    "orch_wake_me",
    "orch_config_set",
  ]) {
    expect(text).toContain(`\`${tool}`);
  }
});

test("no resends reads as never", () => {
  expect(formatOrchestratorClaudeMd({ ...FACTS, resendAfterMin: [] })).toContain(
    "re-sent never;",
  );
});

test("with no workspace the role file says it works in its home and has no repos to spawn in", () => {
  const text = formatOrchestratorClaudeMd({
    ...FACTS,
    workspace: FACTS.home,
    scope: [],
  });

  expect(text.split("\n").slice(5, 8)).toEqual([
    "- You have no workspace: you work in your home, `/Users/p/.orch/orchestrators/acme`.",
    "- Your home is `/Users/p/.orch/orchestrators/acme`: this file, `notes/` (your own memory) and `todo.md` (your to-do list). Keep both current: they are your memory across restarts.",
    "- You have no repos yet, so you cannot spawn an agent until Anna adds one to your scope.",
  ]);
});

test("it explains messaging, grants and locks, and names the CLI forms for sessions with no orch tools", () => {
  const text = formatOrchestratorClaudeMd(FACTS);

  expect(text).toContain("## Messages, grants and locks");
  expect(text).toContain('"A asks to tell B: ..."');
  expect(text).toContain('messaging = "direct"');
  expect(text).toContain("orch does not enforce it");
  expect(text).toContain('`orch message <to> "<text>"`');
  expect(text).toContain("`orch status-set <done|need_orchestrator|background>`");
  expect(text).toContain('`orch expect --what "..." --by <40m>`');
});

test("it says that the person's words can be work: hand the event back, then re-ask or resolve it", () => {
  const text = formatOrchestratorClaudeMd(FACTS);

  expect(text).toContain("`orch_event_ask_reply {working: true}`");
  expect(text).toContain("ask again with `orch_event_update`");
  expect(text).toContain("close it with `orch_event_resolve`");
  expect(text).toContain("wakes you after 24 h");
});

test("with no name set it works for the user and reads as plain English", () => {
  const text = formatOrchestratorClaudeMd({ ...FACTS, person: configFrom({}).person });

  expect(text).toContain(
    'You are the orchestrator "acme", working for the user. You manage',
  );
  expect(text).toContain("## Talking to the user");
  expect(text).toContain("- The user is chatting with you now:");
  expect(text).not.toContain("Anna");
});
