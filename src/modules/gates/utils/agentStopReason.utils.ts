/** What an agent is told the first time it ends a turn without saying how. A session
 * that started before orch was installed has no orch tools, so the same two
 * declarations are also a command it can run in Bash; `binary` is the shell command
 * that starts orch, by absolute path, so no PATH is needed. */
export function agentStopReason(binary: string): string {
  return [
    "Declare how this turn ends, then stop.",
    "Call orch_status_set (state done, need_orchestrator or background with until, and a short note),",
    `or run in Bash: ${binary} status-set <done|need_orchestrator|background> [--until 45m] --note "..."`,
    "If you wait for something outside you (CI, a review), call orch_expect,",
    `or run in Bash: ${binary} expect --what "..." --by 40m`,
  ].join(" ");
}
