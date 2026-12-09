import { z } from "zod";

export const HelpInputSchema = z.strictObject({});

const HelpEntrySchema = z.object({ usage: z.string(), summary: z.string() });

export const HelpOutputSchema = z.object({
  version: z.string(),
  commands: z.array(HelpEntrySchema),
  transports: z.array(HelpEntrySchema),
  mcpTools: z.array(z.object({ name: z.string(), description: z.string() })),
});

export type HelpInput = z.infer<typeof HelpInputSchema>;
export type HelpOutput = z.infer<typeof HelpOutputSchema>;
