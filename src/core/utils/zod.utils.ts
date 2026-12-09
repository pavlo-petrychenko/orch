import type { z } from "zod";

import { JsonRecordSchema } from "@/core/schemas/json.schema.ts";
import type { JsonRecord, JsonValue } from "@/core/types/json.typedefs.ts";

/** One line per problem, each led by the path of the offending key. */
export function describeIssues(error: z.ZodError): string {
  return error.issues
    .map((issue) => {
      const where = issue.path.join(".");
      return where === "" ? issue.message : `${where}: ${issue.message}`;
    })
    .join("; ");
}

const DEFS_PREFIX = "#/$defs/";

function inline(
  node: JsonValue,
  defs: JsonRecord,
  inProgress: readonly string[],
): JsonValue {
  if (Array.isArray(node)) return node.map((item) => inline(item, defs, inProgress));
  const record = JsonRecordSchema.safeParse(node);
  if (!record.success) return node;
  const ref = record.data["$ref"];
  if (ref !== undefined) {
    const text = String(ref);
    const name = text.startsWith(DEFS_PREFIX) ? text.slice(DEFS_PREFIX.length) : null;
    const target = name === null ? undefined : defs[name];
    // A definition that refers back to itself (a JSON value holds JSON values) cannot
    // be unrolled; at the second visit it becomes "anything", which is what it means.
    if (name === null || target === undefined || inProgress.includes(name)) return {};
    return inline(target, defs, [...inProgress, name]);
  }
  return Object.fromEntries(
    Object.entries(record.data).flatMap(([key, child]) =>
      key === "$defs" ? [] : [[key, inline(child, defs, inProgress)]],
    ),
  );
}

/** Rewrites a JSON Schema so it holds no `$ref` and no `$defs`: each reference is
 * replaced by the definition it names, and a reference that loops back or names
 * nothing becomes the empty schema (any value). A client then never has to resolve
 * anything, and cannot be left with a reference it cannot follow. */
export function inlineRefs(schema: JsonRecord): JsonRecord {
  const defs = JsonRecordSchema.safeParse(schema["$defs"]);
  const inlined = inline(schema, defs.success ? defs.data : {}, []);
  const record = JsonRecordSchema.safeParse(inlined);
  return record.success ? record.data : {};
}
