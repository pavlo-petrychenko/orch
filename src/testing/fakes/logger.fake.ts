import type { LOG_LEVELS } from "@/core/constants/protocol.constants.ts";
import type { Logger } from "@/gateways/logger/logger.typedefs.ts";

export type LoggedEntry = {
  readonly level: (typeof LOG_LEVELS)[number];
  readonly message: string;
};

export type LoggerFake = Logger & { readonly entries: readonly LoggedEntry[] };

/** A `Logger` that collects every call in order instead of writing anywhere. */
export function makeLoggerFake(): LoggerFake {
  const entries: LoggedEntry[] = [];
  return {
    entries,
    debug: (message) => void entries.push({ level: "debug", message }),
    info: (message) => void entries.push({ level: "info", message }),
    warn: (message) => void entries.push({ level: "warn", message }),
    error: (message) => void entries.push({ level: "error", message }),
  };
}
