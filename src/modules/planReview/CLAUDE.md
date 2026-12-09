# modules/planReview

Plans an agent sends to agent-plan-review become one `plan_review` queue event each.
orch learns of them from that tool's `events.jsonl`, not from the hooks.

- `services/planTail` - the loop's ticker: reads the log from a saved byte offset (watch + `plan_review.poll_s`), whole lines only; first sight starts at the end; a truncated or replaced file is read from the start
- `services/planReview` - one line to the queue: `plan.submitted` opens, updates or reopens the one event of the plan (`dedupeKey plan:<planId>`); approved / changes_requested / rejected resolves it, frees the agent and wakes the orchestrator. Idempotent: a line may be read twice
- `services/planReconcile` - the loop's second ticker: every `plan_review.reconcile_s` (and at boot) asks the plan-review server (`planReviewApi`, GET only) for the reviews of every terminal orch owns; only the newest version per plan counts; decided resolves the event. A pending plan waits on the person only if it is its terminal's newest submission, nobody closed it by hand at that version, and the agent still waits (a `plan_review_check` of it still runs, or it has not moved on: its transcript, read through `claudeFiles`, holds no prompt after the plan and its last tool call is a plan review one; unreadable: `plan_review.backfill_max_age_h`). Any other pending plan is ignored, and its open event is closed with the agent let go. Goes through `planReview`, so log and reconcile make one event. `orch plans sync [--dry-run]` says why for each ignored plan
- `services/planFallback` - shared, in memory: a `plan_review_submit` call that no line announces within `plan_review.fallback_s` puts the agent in `waiting_person` (the old hook detection)
- `repositories/planCursor` - `plan_log_cursor`: file identity + offset per log path
- Agent is found by the line's terminal (`OwnershipService`); an unsupervised terminal is ignored
- `[orchestrators."<name>"] review_plans = true` (off by default): the plan is created snoozed for `plan_review.orchestrator_review_min`, the orchestrator is woken to review first; `orch plans forward <event>` or the time ending hands it to the person
- CLI: `orch plans [--orchestrator <name>]`, `orch plans forward <event>`, `orch plans sync [--dry-run]`; no MCP tool
- The log's fields and meaning are in agent-plan-review's README ("Plan event log")
