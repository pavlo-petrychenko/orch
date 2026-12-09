import { z } from "zod";

import {
  CREATABLE_KINDS,
  MAX_LINE_CHARS,
  MAX_TITLE_CHARS,
} from "@/modules/events/constants/events.constants.ts";
import { BlocksSchema } from "@/modules/events/schemas/blocks.schema.ts";
import { PrioritySchema } from "@/modules/journal/index.ts";

export const EventCreateInputSchema = z.strictObject({
  kind: z.enum(CREATABLE_KINDS),
  title: z.string().min(1).max(MAX_TITLE_CHARS),
  line: z.string().max(MAX_LINE_CHARS).optional(),
  priority: PrioritySchema.optional(),
  blocks: BlocksSchema,
  dedupeKey: z.string().min(1).max(120).optional(),
});

export const EventCreateOutputSchema = z.object({
  id: z.string(),
  kind: z.string(),
  priority: PrioritySchema,
  state: z.string(),
  deduped: z.boolean(),
  next: z.string(),
});

export type EventCreateInput = z.infer<typeof EventCreateInputSchema>;
export type EventCreateOutput = z.infer<typeof EventCreateOutputSchema>;
