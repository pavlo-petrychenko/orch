# modules/messaging

How agents of one orchestrator talk, what they may do, and who uses a shared resource.
The state is the journal's (`messages`, `grants`, `locks`; reducers `messaging` and
`lock`); this module is the tools and the rules around them.

- `services/messaging` - who may write to whom. An agent writes to its orchestrator or,
  under `[orchestrators."<name>"] messaging`, to a sibling: `direct` is delivered, the
  default `via_orchestrator` is a wake ("A asks to tell B: ...") the orchestrator acts on
- Delivery is the events module's (`eventDelivery`, `event_wait`): `event_wait` returns it,
  else typed when at rest, else the next Stop. It is recorded as orch's own text, so it is not the person typing
- Every message is also an `fyi` event, so Activity shows "A -> B: ..."; no message crosses to another orchestrator
- `services/grants` - a record of what an agent may do; the agent reads it in `orch_status`; nothing enforces it
- `services/locks` - `lock_acquire` grants at once or queues the agent (`waiting_external`
  until its turn); the journal hands the lock on at release or at the TTL (`locks.max_ttl_min`)
  and types the next holder a notice; a closed or released agent leaves every lock
- `sendFromPerson` - the person's words (from Telegram) to the orchestrator (a wake, "<person.name> writes: ...") or to a live agent (direct), as a message from `person.name`
- Tools: `agent_message`, `orch_grant_record` (orchestrator only), `orch_grants_list`,
  `orch_lock_acquire`, `orch_lock_release`. CLI: `message`, `grants`, `lock acquire|release`
- Caller identity is terminal ownership, as in `events`: a plain terminal is the person and has no sender
