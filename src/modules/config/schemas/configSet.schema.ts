import { z } from "zod";

import { JsonValueSchema } from "@/core/schemas/json.schema.ts";
import { jsonOrString } from "@/core/utils/args.utils.ts";

/** A string that parses as JSON is that JSON, on every surface: an MCP client that
 * sends `"5"` for a number means 5, as `config set a.b 5` does. */
const settingValue = z.preprocess((raw) => {
  const text = z.string().safeParse(raw);
  return text.success ? jsonOrString(text.data) : raw;
}, JsonValueSchema);

/** `value` null removes the key, which brings back its default. */
export const ConfigSetInputSchema = z.strictObject({
  path: z.string().min(1),
  value: settingValue,
});

export const ConfigSetOutputSchema = z.object({
  path: z.string(),
  value: JsonValueSchema,
  previous: JsonValueSchema,
});

export type ConfigSetInput = z.infer<typeof ConfigSetInputSchema>;
export type ConfigSetOutput = z.infer<typeof ConfigSetOutputSchema>;
