# modules/events

The agent's side of the event queue: what an agent or an orchestrator puts in front of
The person, and how their answer gets back. An event is a kind plus content blocks.

- `constants/kindRules` - each kind's required blocks; the `event_create` tool description and the refusal text both come from this one table
- `schemas/blocks` - the 11 block types, each strict; `eventView` is what `show`, `list` and the board print
- `services/events` - the one writer: every change appends a domain event, wakes `event_wait`, and moves the agent in and out of `waiting_person`
- `services/eventDelivery` - the `deliver_message` channel: an answer, an Ask message, an agent message or a lock notice is typed when the agent is at rest; `takeForStop` hands the rest over at the Stop hook
- `services/eventWaiters` - shared: who blocks in `event_wait`, so a write ends the wait at once
- Delivery order: `event_wait` returns it; else typed at rest (`wakes/atRest`: a backgrounded MCP task does not make a terminal busy); else the next Stop's block reason. Nothing is typed into a busy terminal.
- An Ask on an event whose agent is released, closed or lost (also one queued for it before, swept at boot) is not typed to its terminal: it wakes the orchestrator, once per Ask, which replies with `orch_event_ask_reply`
- Hand-back: `handed_back` is live but not waiting on the person (their words are work). In by an answer with `keepOpen` at delivery (`keepAnswerOpen` sets it on an answer not yet delivered), `orch ask --hand-back`, or `ask_reply {working: true}`; out by `event_update` (back to `open`, pings reset; an orchestrator may also re-ask a handed-back event of one of its agents) or a resolve. Its `event.handback` timer wakes the orchestrator after `events.handed_back_wake_h`.
- Tools: `orch_event_create|update|resolve|list|wait|ask_reply`. CLI: `orch queue`, `show`, `resolve` (also `event-resolve`), and for sessions with no orch tools `ask-reply`, `event-wait`; every typed text that asks for a tool names its CLI form. The person's commands are in `modules/queue`.
- Caller identity is terminal ownership (`OwnershipService`), not the caller scope: `HC_TERMINAL_ID` makes the person's own Herdr shell look like an agent.
- An agent may touch only its own events; an orchestrator may reply on and resolve any event of its orchestrator, a released agent's too (shown as `agent (released)`); `fyi` and `general` never hold the agent in `waiting_person`.
