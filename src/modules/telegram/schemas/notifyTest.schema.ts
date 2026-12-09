import { z } from "zod";

export const NotifyTestInputSchema = z.strictObject({ text: z.string().min(1) });

export const NotifyTestOutputSchema = z.object({
  messageId: z.number().int(),
  chatId: z.string(),
});

export type NotifyTestInput = z.infer<typeof NotifyTestInputSchema>;
export type NotifyTestOutput = z.infer<typeof NotifyTestOutputSchema>;
