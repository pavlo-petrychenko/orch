import { z } from "zod";

import type { JsonRecord, JsonValue } from "@/core/types/json.typedefs.ts";

/** Decodes any JSON-serializable value; the one schema that stands in for "a JSON
 * document" wherever a payload crosses a boundary untyped. */
export const JsonValueSchema: z.ZodType<JsonValue> = z.json();

/** A JSON object, and only that: not an array, not a scalar. */
export const JsonRecordSchema: z.ZodType<JsonRecord> = z.record(
  z.string(),
  JsonValueSchema,
);
