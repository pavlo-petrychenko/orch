import { z } from "zod";

import { JsonValueSchema } from "@/core/schemas/json.schema.ts";

export const ConfigGetInputSchema = z.strictObject({
  path: z.string().min(1).optional(),
});

export const ConfigGetOutputSchema = z.object({
  path: z.string(),
  value: JsonValueSchema,
});

/** A config file, or one of its sections, as plain JSON. */
export const ConfigRecordSchema = z.record(z.string(), JsonValueSchema);

export type ConfigGetInput = z.infer<typeof ConfigGetInputSchema>;
export type ConfigGetOutput = z.infer<typeof ConfigGetOutputSchema>;
