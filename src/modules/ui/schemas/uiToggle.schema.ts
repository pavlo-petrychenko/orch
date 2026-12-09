import { z } from "zod";

export const UiToggleInputSchema = z.strictObject({
  herdrHome: z.string().nullable(),
});

export const UiToggleOutputSchema = z.object({
  herdrHome: z.string(),
});

export type UiToggleInput = z.infer<typeof UiToggleInputSchema>;
export type UiToggleOutput = z.infer<typeof UiToggleOutputSchema>;
