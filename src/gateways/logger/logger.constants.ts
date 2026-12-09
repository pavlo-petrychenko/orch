// 1 MiB, 2 kept generations: <path> is the live file; a write that would push it over
// the cap rotates <path>.1 -> <path>.2 (dropping any existing <path>.2) and
// <path> -> <path>.1 first. A lower number is more recent.
export const MAX_LOG_BYTES = 1_048_576;
export const KEPT_GENERATIONS = 2;

export const LEVEL_ORDER = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
} as const;
