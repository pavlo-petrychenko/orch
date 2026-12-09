import { z } from "zod";

export const QueueResultSchema = z.object({
  id: z.string(),
  state: z.string(),
  note: z.string(),
});

export type QueueResult = z.infer<typeof QueueResultSchema>;
