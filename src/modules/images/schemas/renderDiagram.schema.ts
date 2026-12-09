import { z } from "zod";

import {
  DIAGRAM_KINDS,
  MAX_DIAGRAM_SOURCE_CHARS,
} from "@/modules/images/constants/images.constants.ts";

const InlineImageSchema = z.object({ mimeType: z.string(), data: z.string() });

export const RenderDiagramInputSchema = z.strictObject({
  kind: z.enum(DIAGRAM_KINDS),
  source: z.string().min(1).max(MAX_DIAGRAM_SOURCE_CHARS),
});

/** `image` is the PNG itself, base64: the MCP server hands it to the agent as an image
 * so it can look at what it drew. It is null when the image is too big to hand back. */
export const RenderDiagramOutputSchema = z.object({
  id: z.string(),
  path: z.string(),
  bytes: z.number().int().positive(),
  note: z.string(),
  image: InlineImageSchema.nullable(),
});

export type RenderDiagramInput = z.infer<typeof RenderDiagramInputSchema>;
export type RenderDiagramOutput = z.infer<typeof RenderDiagramOutputSchema>;
