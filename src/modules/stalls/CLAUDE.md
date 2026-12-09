# modules/stalls

A tool call with no result for `agents.stall_min` (12) minutes is almost always a
permission prompt nobody sees. The rules are those of `~/.claude/tools/agent-stall-watchdog.py`.

- `services/stallScan` - a loop ticker, once a minute: every `working` agent's transcript
  (and its subagents') through the `claudeFiles` gateway; the oldest hit moves the agent
  to `stalled` and wakes the orchestrator; a reported call is not reported again
- `utils/pendingTools` - pure: `tool_use` with no `tool_result`, aged by its line's
  `timestamp`; skips `Agent`, `Monitor`, `Workflow` and `run_in_background` calls
- A backgrounded MCP call gets a result at 120 s, so it never counts
