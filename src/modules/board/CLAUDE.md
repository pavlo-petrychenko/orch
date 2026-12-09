# modules/board

The files the UI reads: `~/.orch/ui/board.json` and `~/.orch/ui/events/<id>.json`. The
contract (fields, when they change, what a UI may rely on) is `docs/ui-contract.md`.

- `services/boardWriter` - a loop ticker, last in the loop: when the event log has moved
  it builds the board and writes it; nothing that reads the same as the file is rewritten.
  Every write is a temporary file renamed over the target; the UI never writes
- `utils/boardSnapshot` - pure: projections in, `Board` out. Orchestrator `status` is its
  terminal's busy or at rest, or `failed` (with `error`) when its start failed; its `summary` is derived (what waits, how many agents work)
- `schemas/board` - the zod shape of `board.json`; the contract's source of truth
- `writtenAt` is renewed at least every 30 s (a heartbeat), so a UI can tell a quiet daemon from a dead one
- `rev` is the event-log sequence number the snapshot reflects; it only grows
- A snoozed event is in `queue` (state `snoozed`) but not in an orchestrator's `waiting`
- `person` is `{id: "person", name}`: `name` is `person.name`, null at the default, so a UI never holds a name of its own
