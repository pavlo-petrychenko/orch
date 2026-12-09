import { z } from "zod";

export const KeepInputSchema = z.strictObject({ id: z.string().min(1) });

export type KeepInput = z.infer<typeof KeepInputSchema>;
