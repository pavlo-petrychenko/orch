# modules/outbox

Effects to deliver with retries. The journal writes a row `(channel, target, payload,
next_at)`; this module sends it and records the result.

- `services/dispatcher` - due rows grouped per (channel, target), handed to the channel's handler
- A handler answers `sent`, `defer` (not now, no attempt counted), `retry` (backoff), `fail` or `drop`; or `each` with one of those per row, when a row is its own delivery (`telegram`)
- `retry` waits along `outbox.backoff_s`, at least `notBeforeMs` (a 429's `retry_after`)
- Channels are injected by the daemon (`use`): `wake` from `wakes`, `telegram` from `telegram`
- `utils/backoff` - the wait before the next attempt, null once the schedule is used up
