import { z } from "zod";

/** The fields of a tool call's input that tell which review or which background task it
 * is about. */
const ToolInputSchema = z.looseObject({
  reviewId: z.string().optional(),
  task_id: z.string().optional(),
});

/** What a tool returned, as one text: a string, or text blocks joined. */
const ResultContentSchema = z.union([
  z.string(),
  z
    .array(z.looseObject({ text: z.string().optional() }))
    .transform((parts) => parts.map((part) => part.text ?? "").join("\n")),
]);

/** One block of a transcript message: text, a tool call (`id`, `name`, `input`) or a
 * tool result (`tool_use_id`, `content`). */
const BlockSchema = z.looseObject({
  type: z.string(),
  text: z.string().optional(),
  id: z.string().optional(),
  name: z.string().optional(),
  input: ToolInputSchema.optional().catch(undefined),
  tool_use_id: z.string().optional(),
  content: ResultContentSchema.optional().catch(undefined),
});

/** A transcript line as far as the plan reconcile reads it: who wrote it, when, and its
 * message. A typed prompt is a plain string, read as one text block;
 * a tool result or a call is a list of blocks. */
const TranscriptEntrySchema = z.looseObject({
  type: z.string(),
  timestamp: z.string().optional(),
  isMeta: z.boolean().optional(),
  isSidechain: z.boolean().optional(),
  message: z
    .looseObject({
      content: z
        .union([
          z.string().transform((text): TranscriptBlock[] => [{ type: "text", text }]),
          z.array(BlockSchema),
        ])
        .catch([]),
    })
    .optional(),
});

export type TranscriptEntry = z.infer<typeof TranscriptEntrySchema>;
export type TranscriptBlock = z.infer<typeof BlockSchema>;

/** The entry on one line, or null for a line that is not one: a read of the end of the
 * file starts in the middle of a line. */
export function parseTranscriptEntry(line: string): TranscriptEntry | null {
  try {
    const parsed = TranscriptEntrySchema.safeParse(JSON.parse(line));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
