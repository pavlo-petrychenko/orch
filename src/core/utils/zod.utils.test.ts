import { expect, test } from "bun:test";

import { z } from "zod";

import { describeIssues, inlineRefs } from "./zod.utils.ts";

test("issues are joined, each led by its key path", () => {
  const schema = z.object({ a: z.number(), b: z.object({ c: z.string() }) });
  const result = schema.safeParse({ a: "x", b: {} });
  expect(result.success).toBe(false);
  if (result.success) return;
  const text = describeIssues(result.error);
  expect(text).toContain("a: ");
  expect(text).toContain("b.c: ");
  expect(text).toContain("; ");
});

test("a root-level issue has no path prefix", () => {
  const result = z.string().safeParse(1);
  expect(result.success).toBe(false);
  if (result.success) return;
  expect(describeIssues(result.error)).toBe(
    "Invalid input: expected string, received number",
  );
});

test("inlineRefs replaces a reference by its definition and drops the definitions", () => {
  const schema = {
    type: "object",
    properties: { a: { $ref: "#/$defs/s" }, b: { $ref: "#/$defs/s" } },
    $defs: { s: { type: "string", minLength: 1 } },
  };

  expect(inlineRefs(schema)).toEqual({
    type: "object",
    properties: {
      a: { type: "string", minLength: 1 },
      b: { type: "string", minLength: 1 },
    },
  });
});

test("inlineRefs turns a self-reference and an unknown reference into any value", () => {
  const schema = {
    properties: { v: { $ref: "#/$defs/tree" }, w: { $ref: "#/elsewhere" } },
    $defs: { tree: { type: "array", items: { $ref: "#/$defs/tree" } } },
  };

  expect(inlineRefs(schema)).toEqual({
    properties: {
      v: { type: "array", items: {} },
      w: {},
    },
  });
});
