import { z } from "zod";

import { HookEnvelopeSchema } from "@/core/schemas/hookEnvelope.schema.ts";
import { JsonValueSchema } from "@/core/schemas/json.schema.ts";

export const HookIngestInputSchema = HookEnvelopeSchema;

export const HookIngestOutputSchema = z.object({
  accepted: z.literal(true),
  handled: z.boolean(),
  result: JsonValueSchema.nullable(),
});

export type HookIngestOutput = z.infer<typeof HookIngestOutputSchema>;
