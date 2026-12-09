export const TELEGRAM_API_BASE = "https://api.telegram.org";
export const SEND_TIMEOUT_MS = 15_000;
export const HTTP_UNAUTHORIZED = 401;
export const HTTP_TOO_MANY_REQUESTS = 429;
export const TOKEN_PLACEHOLDER = "<token>";

/** A long poll waits this long beyond Telegram's own timeout before orch gives up on the
 * connection. */
export const POLL_GRACE_MS = 10_000;
