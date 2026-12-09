import { z } from "zod";

import { ORCHESTRATOR_STATUSES } from "@/modules/board/constants/board.constants.ts";
import { EventSummarySchema } from "@/modules/events/index.ts";
import {
  EVENT_STATES,
  PERSON_ID,
} from "@/modules/journal/constants/journal.constants.ts";
import { AGENT_STATES } from "@/modules/journal/constants/journal.constants.ts";
import { EventKindSchema } from "@/modules/journal/index.ts";

/** One choice for `orch new --workspace`: a configured workspace, then `other`. `path`
 * is as written in the config (it may start with `~`), and null for `other`. */
export const BoardWorkspaceSchema = z.object({
  id: z.string(),
  label: z.string(),
  path: z.string().nullable(),
});

export const BoardOrchestratorSchema = z.object({
  id: z.string(),
  name: z.string(),
  terminalId: z.string().nullable(),
  /** `failed`: orch could not start it; `error` says why, and orch tries again. */
  status: z.enum(ORCHESTRATOR_STATUSES),
  error: z.string().nullable(),
  summary: z.string(),
  workspace: z.string().nullable(),
  spaceId: z.string().nullable(),
  /** The `--model` of its stored launch as written (`opus`, `fable`), or null when it
   * picks none or orch did not create it. */
  model: z.string().nullable(),
  /** The newest live event the orchestrator raised itself: it asks the person by name. */
  tagged: z
    .object({ eventId: z.string(), title: z.string(), at: z.number().int() })
    .nullable(),
  lastAt: z.number().int(),
  counts: z.object({
    waiting: z.number().int().nonnegative(),
    p1: z.number().int().nonnegative(),
    p2: z.number().int().nonnegative(),
    p3: z.number().int().nonnegative(),
    agents: z.number().int().nonnegative(),
    agentsWorking: z.number().int().nonnegative(),
  }),
});

export const BoardAgentSchema = z.object({
  id: z.string(),
  name: z.string(),
  orchestratorId: z.string(),
  orchestrator: z.string(),
  terminalId: z.string(),
  spaceId: z.string().nullable(),
  state: z.enum(AGENT_STATES),
  since: z.number().int(),
  deadlineAt: z.number().int().nullable(),
  line: z.string(),
  waiting: z.number().int().nonnegative(),
  /** The person is typing to this agent: `personActive` is true while `personActiveUntil` is
   * after `at`. A UI that outlives the snapshot compares the time with its own clock. */
  personActive: z.boolean(),
  personActiveUntil: z.number().int().nullable(),
  /** The locks it holds or stands in line for. */
  locks: z.array(z.object({ name: z.string(), role: z.enum(["holds", "queued"]) })),
});

/** A lock someone holds or waits for, with the agents by their current names. */
export const BoardLockSchema = z.object({
  orchestratorId: z.string(),
  name: z.string(),
  holder: z
    .object({
      agentId: z.string(),
      agent: z.string(),
      reason: z.string(),
      since: z.number().int(),
      expiresAt: z.number().int(),
    })
    .nullable(),
  queue: z.array(
    z.object({
      agentId: z.string(),
      agent: z.string(),
      reason: z.string(),
      since: z.number().int(),
    }),
  ),
});

export const BoardQueueEntrySchema = EventSummarySchema.extend({
  orchestratorId: z.string(),
  /** The orchestrator was closed: the event stays until it is resolved. */
  orchestratorClosed: z.boolean(),
  agentId: z.string().nullable(),
  agent: z.string().nullable(),
  line: z.string(),
  pings: z.number().int().nonnegative(),
  snoozedUntil: z.number().int().nullable(),
  staleRemoveAt: z.number().int().nullable(),
  images: z.number().int().nonnegative(),
  /** Set while the event is `handed_back`: who works on it, the agent's name or the
   * orchestrator's. Null in every other state. */
  heldBy: z.string().nullable(),
});

export const BoardActivitySchema = z.object({
  id: z.string(),
  kind: EventKindSchema,
  title: z.string(),
  from: z.string(),
  orchestratorId: z.string(),
  state: z.enum(EVENT_STATES),
  at: z.number().int(),
});

/** The person orch works for: `id` is how events and Ask threads name them, `name` is
 * `person.name` from the config, or null while the config leaves it at the default. */
export const BoardPersonSchema = z.object({
  id: z.literal(PERSON_ID),
  name: z.string().nullable(),
});

/** `~/.orch/ui/board.json`: everything the UI's first screen needs, in one file. */
export const BoardSchema = z.object({
  v: z.literal(1),
  rev: z.number().int().nonnegative(),
  at: z.number().int(),
  /** When orch last wrote the file: at least every 30 s, changed or not. */
  writtenAt: z.number().int(),
  person: BoardPersonSchema,
  orchestrators: z.array(BoardOrchestratorSchema),
  workspaces: z.array(BoardWorkspaceSchema),
  queue: z.array(BoardQueueEntrySchema),
  agents: z.array(BoardAgentSchema),
  locks: z.array(BoardLockSchema),
  activity: z.array(BoardActivitySchema),
});

export type Board = z.infer<typeof BoardSchema>;
export type BoardPerson = z.infer<typeof BoardPersonSchema>;
export type BoardWorkspace = z.infer<typeof BoardWorkspaceSchema>;
export type BoardOrchestrator = z.infer<typeof BoardOrchestratorSchema>;
export type BoardLock = z.infer<typeof BoardLockSchema>;
export type BoardAgent = z.infer<typeof BoardAgentSchema>;
export type BoardQueueEntry = z.infer<typeof BoardQueueEntrySchema>;
