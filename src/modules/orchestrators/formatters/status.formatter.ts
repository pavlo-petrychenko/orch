import type { ArgsError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { flagValue } from "@/core/utils/args.utils.ts";
import { formatDurationMs } from "@/core/utils/duration.utils.ts";
import type {
  StatusInput,
  StatusOutput,
} from "@/modules/orchestrators/schemas/status.schema.ts";

type AgentLine = StatusOutput["orchestrators"][number]["agents"][number];
type OrchestratorLocks = StatusOutput["orchestrators"][number]["locks"];

/** `status [--orchestrator <name>]`, and `list` the same. */
export function statusArgs(tokens: readonly string[]): Result<StatusInput, ArgsError> {
  const orchestrator = flagValue(tokens, "--orchestrator");
  return { ok: true, value: orchestrator === null ? {} : { orchestrator } };
}

function personWhy(agent: AgentLine): string {
  if (agent.personPrompt === null) return "";
  const at = new Date(agent.personPrompt.at).toISOString().slice(11, 19);
  return ` since ${at}Z by "${agent.personPrompt.text}"`;
}

function agentLine(agent: AgentLine, now: number): string {
  const due =
    agent.deadlineAt === null || agent.deadlineAt <= now
      ? ""
      : `, due in ${formatDurationMs(agent.deadlineAt - now)}`;
  const person = agent.personActive ? `, person active${personWhy(agent)}` : "";
  return `${agent.name} (${agent.terminal}) ${agent.state} for ${formatDurationMs(now - agent.since)}${due}${person}: ${agent.line}`;
}

function grantLines(agent: AgentLine): readonly string[] {
  return agent.grants.map((grant) => {
    const scope = grant.scope === null ? "" : ` [${grant.scope}]`;
    const until =
      grant.until === null ? "" : `, until ${new Date(grant.until).toISOString()}`;
    return `    grant: ${grant.what}${scope}${until}`;
  });
}

function lockLine(lock: OrchestratorLocks[number]): string {
  const held =
    lock.holder === null
      ? "free"
      : `held by ${lock.holder.agent} (${lock.holder.reason}) until ${new Date(lock.holder.expiresAt).toISOString()}`;
  const line =
    lock.queue.length === 0
      ? ""
      : `, waiting: ${lock.queue.map((w) => w.agent).join(", ")}`;
  return `  lock ${lock.name}: ${held}${line}`;
}

/** Orchestrators, their open wakes, and their agents, one line each. */
export function formatStatus(output: StatusOutput): readonly string[] {
  if (output.orchestrators.length === 0) return ["no orchestrators registered"];
  return output.orchestrators.flatMap((orchestrator) => [
    `${orchestrator.name} (${orchestrator.id}) in ${orchestrator.terminal ?? "no terminal"}: ${orchestrator.openWakes.length} open wake(s), ${orchestrator.agents.length} agent(s)`,
    ...orchestrator.openWakes.map(
      (wake) => `  wake ${wake.id} [${wake.reason}] ${wake.body}`,
    ),
    ...orchestrator.agents.flatMap((agent) => [
      `  ${agentLine(agent, output.now)}`,
      ...grantLines(agent),
    ]),
    ...orchestrator.locks.map(lockLine),
  ]);
}

/** Just the agents, one line each, with their orchestrator. */
export function formatList(output: StatusOutput): readonly string[] {
  const lines = output.orchestrators.flatMap((orchestrator) =>
    orchestrator.agents.map(
      (agent) => `${orchestrator.name}/${agentLine(agent, output.now)}`,
    ),
  );
  return lines.length === 0 ? ["no agents"] : lines;
}
