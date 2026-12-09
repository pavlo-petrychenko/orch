import { z } from "zod";

import { JsonValueSchema } from "@/core/schemas/json.schema.ts";

/** A transcript line as far as the stall scan reads it: when it was written and the
 * `tool_use` / `tool_result` blocks of its message. Everything else passes through. */
const ContentBlockSchema = z.looseObject({
  type: z.string(),
  id: z.string().optional(),
  name: z.string().optional(),
  input: JsonValueSchema.optional(),
  tool_use_id: z.string().optional(),
});

export const TranscriptLineSchema = z.looseObject({
  timestamp: z.string().optional(),
  message: z
    .looseObject({
      // Plain-text content (a typed prompt) holds no tool blocks: read as none.
      content: z.array(ContentBlockSchema).catch([]),
    })
    .optional(),
});

/** The fields of a tool call's input that say what it does, or that it runs in the
 * background. */
export const ToolCallInputSchema = z.looseObject({
  run_in_background: z.boolean().optional(),
  command: z.string().optional(),
  description: z.string().optional(),
});
