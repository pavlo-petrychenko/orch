# modules/signals

The ten Claude Code hooks. Each `@Hook` is a declaration; all of them run
`useCases/hookSignal`, which asks the in-memory ownership map who owns the terminal and
returns at once for nobody. Identity is `HC_TERMINAL_ID`, never the session id.

- `services/agentSignals` - hook to agent signal: prompt (a person unless it is a
  `<task-notification>`, a text orch just typed, or an `<hc from="tX">` message from a terminal orch
  owns; an unknown sender stays a person; the prompt's first 40 chars say why), tool (a `plan_review_submit` also starts the `planReview` fallback), AskUserQuestion
  (`waiting_person`; plan review waits come from the plan event log), PermissionRequest (`waiting_permission`, no decision), Stop (the
  agent Stop gate), subagents, SessionEnd (`lost` unless clear/resume/compact)
- `services/orchestratorSignals` - busy / at rest, the person present (their prompt, or their answer to an
  AskUserQuestion that was let through), the tool gate, the Stop gate
- `schemas/hookPayload` - the payload fields orch reads, from recorded sessions
- Every failure answers "no decision": hooks fail open
