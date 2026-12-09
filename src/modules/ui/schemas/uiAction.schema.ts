import { z } from "zod";

import { ERROR_CODES } from "@/core/constants/protocol.constants.ts";
import { JsonValueSchema } from "@/core/schemas/json.schema.ts";

/** The words after `orch ui <verb>`, read the way the plain command reads them. */
export const UiActionInputSchema = z.strictObject({
  args: z.array(z.string()),
});

/** What every `orch ui <verb>` prints, as one JSON line: whether it worked, the
 * event-log revision after it (a UI keeps a button pending until `board.json` reaches
 * it), and the command's own result or its error. A refusal is data here, not an exit
 * code, so the UI shows the reason. */
export const UiActionOutputSchema = z.object({
  ok: z.boolean(),
  verb: z.string(),
  rev: z.number().int().nonnegative(),
  value: JsonValueSchema.nullable(),
  error: z.object({ code: z.enum(ERROR_CODES), message: z.string() }).nullable(),
});

export type UiActionInput = z.infer<typeof UiActionInputSchema>;
export type UiActionOutput = z.infer<typeof UiActionOutputSchema>;
