# modules/gates

The answers orch gives Claude Code back from a hook. Every gate fails open: on any
error the caller returns no decision, so a bug never blocks a session.

- `services/stopReason` + `utils/agentStopReason` - the agent Stop block's text: both forms of each
  declaration (MCP tool, or `<orch binary> status-set` / `expect` in Bash), the binary taken from
  the hooks `install.json` recorded, else the daemon's own
- `utils/orchestratorGate` - PreToolUse for orchestrators: deny a background Bash that sleeps, `hc wait`s or polls, and `CronCreate`;
  reason "orch wakes you; use orch wake_me". A long `plan_review_check` is allowed: Claude Code
  backgrounds it, and it is the only way the orchestrator hears an Ask on its own plan
- `services/orchestratorStopGate` - block Stop with the unacked wakes' text, at most 3 in a
  row per set of wakes (`stop_hook_active` false starts a row); shared per daemon
- `utils/agentStopGate` - block an agent's Stop once per turn when it made no declaration
- `utils/claudeOutput` - the PreToolUse deny, Stop block and PermissionRequest allow/deny JSON shapes
- `services/permissionGate` - an agent's permission prompt becomes a P1 `permission` event; the hook
  blocks up to `events.permission_wait_s` for `orch allow|deny`, and a terminal answer wins
- `services/askRedirect` - AskUserQuestion becomes one `question` event per question: an agent's always,
  an orchestrator's unless the person is there (`services/personActivity`, from the log: a restart keeps it)
- `utils/permissionDraft`, `utils/askDraft` - the event(s) a prompt or a question turns into
