import { z } from "zod";

import { JsonRecordSchema, JsonValueSchema } from "@/core/schemas/json.schema.ts";
import { EVENT_STATES } from "@/modules/journal/constants/journal.constants.ts";
import {
  EventKindSchema,
  PlanRefSchema,
  PrioritySchema,
} from "@/modules/journal/index.ts";

export const AnswerViewSchema = z.object({
  action: z.string(),
  option: z.string().nullable(),
  text: z.string().nullable(),
  by: z.string(),
  at: z.number().int(),
  deliveredAt: z.number().int().nullable(),
  via: z.string().nullable(),
  /** The answer handed the event back instead of closing it. */
  keepOpen: z.boolean().optional(),
});

export const AskViewSchema = z.object({
  id: z.string(),
  from: z.string(),
  to: z.string(),
  text: z.string(),
  at: z.number().int(),
  deliveredAt: z.number().int().nullable(),
});

/** One event as a reader sees it: names in place of ids, the blocks as written. */
export const EventViewSchema = z.object({
  id: z.string(),
  kind: EventKindSchema,
  priority: PrioritySchema,
  state: z.enum(EVENT_STATES),
  title: z.string(),
  line: z.string(),
  blocks: z.array(JsonRecordSchema),
  orchestrator: z.string(),
  agent: z.string().nullable(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
  touchedAt: z.number().int(),
  pings: z.number().int(),
  snoozedUntil: z.number().int().nullable(),
  staleRemoveAt: z.number().int().nullable(),
  permission: z.object({ toolName: z.string(), toolInput: JsonValueSchema }).nullable(),
  answer: AnswerViewSchema.nullable(),
  resolution: z
    .object({ by: z.string(), reason: z.string(), at: z.number().int() })
    .nullable(),
  asks: z.array(AskViewSchema),
  plan: PlanRefSchema.nullable(),
});

export const EventSummarySchema = z.object({
  id: z.string(),
  kind: EventKindSchema,
  priority: PrioritySchema,
  state: z.enum(EVENT_STATES),
  title: z.string(),
  from: z.string(),
  createdAt: z.number().int(),
  asks: z.number().int().nonnegative(),
  plan: PlanRefSchema.nullable(),
});

export type EventView = z.infer<typeof EventViewSchema>;
export type EventSummary = z.infer<typeof EventSummarySchema>;
