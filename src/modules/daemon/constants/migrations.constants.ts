import core0001 from "@/migrations/0001_core.sql" with { type: "text" };
import projections0002 from "@/migrations/0002_projections.sql" with { type: "text" };
import agentSignals0003 from "@/migrations/0003_agentSignals.sql" with { type: "text" };
import lifecycle0004 from "@/migrations/0004_lifecycle.sql" with { type: "text" };
import queue0005 from "@/migrations/0005_queue.sql" with { type: "text" };
import plans0006 from "@/migrations/0006_plans.sql" with { type: "text" };
import messaging0007 from "@/migrations/0007_messaging.sql" with { type: "text" };
import agentNames0008 from "@/migrations/0008_agentNames.sql" with { type: "text" };
import personPrompt0009 from "@/migrations/0009_personPrompt.sql" with { type: "text" };
import orchestratorClosed0010 from "@/migrations/0010_orchestratorClosed.sql" with { type: "text" };
import orchestratorStartFailure0011 from "@/migrations/0011_orchestratorStartFailure.sql" with { type: "text" };
import handedBack0012 from "@/migrations/0012_handedBack.sql" with { type: "text" };
import telegramMessages0013 from "@/migrations/0013_telegramMessages.sql" with { type: "text" };
import personId0014 from "@/migrations/0014_personId.sql" with { type: "text" };
import type { Migration } from "@/modules/daemon/types/migration.typedefs.ts";

/** Append only: every migration ever shipped, in order. A new file in `src/migrations/`
 * gets its entry here and its hash in `src/migrations/checksums.json`. */
export const MIGRATIONS: readonly Migration[] = [
  { version: 1, name: "0001_core", sql: core0001 },
  { version: 2, name: "0002_projections", sql: projections0002 },
  { version: 3, name: "0003_agentSignals", sql: agentSignals0003 },
  { version: 4, name: "0004_lifecycle", sql: lifecycle0004 },
  { version: 5, name: "0005_queue", sql: queue0005 },
  { version: 6, name: "0006_plans", sql: plans0006 },
  { version: 7, name: "0007_messaging", sql: messaging0007 },
  { version: 8, name: "0008_agentNames", sql: agentNames0008 },
  { version: 9, name: "0009_personPrompt", sql: personPrompt0009 },
  { version: 10, name: "0010_orchestratorClosed", sql: orchestratorClosed0010 },
  {
    version: 11,
    name: "0011_orchestratorStartFailure",
    sql: orchestratorStartFailure0011,
  },
  { version: 12, name: "0012_handedBack", sql: handedBack0012 },
  { version: 13, name: "0013_telegramMessages", sql: telegramMessages0013 },
  { version: 14, name: "0014_personId", sql: personId0014 },
];

export const META_DAEMON_STARTED_AT = "daemon_started_at";
export const META_DAEMON_VERSION = "daemon_version";
export const META_DAEMON_PID = "daemon_pid";

/** Tried this many times before giving up on a lock whose holder keeps coming back. */
export const LOCK_ATTEMPTS = 3;

export const HOME_DIR_MODE = 0o700;
