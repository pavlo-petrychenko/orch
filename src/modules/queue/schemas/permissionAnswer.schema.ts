import { z } from "zod";

import { MAX_REASON_CHARS } from "@/modules/events/constants/events.constants.ts";

export const PermissionAnswerInputSchema = z.strictObject({
  id: z.string().min(1),
  decision: z.enum(["allow", "deny"]),
  always: z.boolean().optional(),
  reason: z.string().max(MAX_REASON_CHARS).optional(),
});

export type PermissionAnswerInput = z.infer<typeof PermissionAnswerInputSchema>;
