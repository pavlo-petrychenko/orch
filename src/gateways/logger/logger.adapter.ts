import {
  appendFileSync,
  existsSync,
  mkdirSync,
  renameSync,
  rmSync,
  statSync,
} from "node:fs";
import { dirname } from "node:path";

import type { LOG_LEVELS } from "@/core/constants/protocol.constants.ts";
import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import type { Clock } from "@/gateways/clock/clock.typedefs.ts";

import { KEPT_GENERATIONS, LEVEL_ORDER, MAX_LOG_BYTES } from "./logger.constants.ts";
import type { Logger } from "./logger.typedefs.ts";

type LogLevel = (typeof LOG_LEVELS)[number];

function currentSize(path: AbsPath): number {
  try {
    return statSync(path).size;
  } catch {
    return 0;
  }
}

function rotate(path: AbsPath): void {
  for (let generation = KEPT_GENERATIONS; generation >= 1; generation -= 1) {
    const from = generation === 1 ? path : `${path}.${generation - 1}`;
    const to = `${path}.${generation}`;
    if (!existsSync(from)) continue;
    if (generation === KEPT_GENERATIONS) rmSync(to, { force: true });
    renameSync(from, to);
  }
}

export function appendWithRotation(path: AbsPath, line: string): void {
  const encoded = `${line}\n`;
  mkdirSync(dirname(path), { recursive: true });
  if (currentSize(path) + Buffer.byteLength(encoded, "utf-8") > MAX_LOG_BYTES) {
    rotate(path);
  }
  appendFileSync(path, encoded, "utf-8");
}

/** The real `Logger`: a size-capped rotating file shared by the CLI, the hooks and the
 * daemon. Logging itself never throws: a logger that can crash a hook defeats it. */
export class LoggerAdapter implements Logger {
  constructor(
    private readonly path: AbsPath,
    private readonly minLevel: LogLevel,
    private readonly clock: Clock,
  ) {}

  private write(level: LogLevel, message: string): void {
    if (LEVEL_ORDER[level] < LEVEL_ORDER[this.minLevel]) return;
    const stamp = new Date(this.clock.nowMs()).toISOString();
    try {
      appendWithRotation(this.path, `${stamp} [${level}] pid=${process.pid} ${message}`);
    } catch {
      // The log folder is unwritable; there is nowhere left to report that.
    }
  }

  debug(message: string): void {
    this.write("debug", message);
  }

  info(message: string): void {
    this.write("info", message);
  }

  warn(message: string): void {
    this.write("warn", message);
  }

  error(message: string): void {
    this.write("error", message);
  }
}
