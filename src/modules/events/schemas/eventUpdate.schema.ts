import { z } from "zod";

import {
  MAX_LINE_CHARS,
  MAX_TITLE_CHARS,
} from "@/modules/events/constants/events.constants.ts";
import { BlocksSchema } from "@/modules/events/schemas/blocks.schema.ts";
import { PrioritySchema } from "@/modules/journal/index.ts";

/** Whatever is given replaces what was there; the blocks are replaced as a whole list. */
export const EventUpdateInputSchema = z
  .strictObject({
    id: z.string().min(1),
    title: z.string().min(1).max(MAX_TITLE_CHARS).optional(),
    line: z.string().max(MAX_LINE_CHARS).optional(),
    priority: PrioritySchema.optional(),
    blocks: BlocksSchema.optional(),
  })
  .refine(
    (input) =>
      input.title !== undefined ||
      input.line !== undefined ||
      input.priority !== undefined ||
      input.blocks !== undefined,
    { message: "give at least one of title, line, priority or blocks to change" },
  );

export const EventUpdateOutputSchema = z.object({
  id: z.string(),
  state: z.string(),
  priority: PrioritySchema,
});

export type EventUpdateInput = z.infer<typeof EventUpdateInputSchema>;
export type EventUpdateOutput = z.infer<typeof EventUpdateOutputSchema>;
