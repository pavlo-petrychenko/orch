import { expect, test } from "bun:test";

import { RenderDiagramInputSchema } from "./renderDiagram.schema.ts";

test("a diagram is mermaid or dot, with a source of a sane size", () => {
  expect(
    RenderDiagramInputSchema.safeParse({ kind: "dot", source: "digraph{}" }).success,
  ).toBe(true);
  expect(
    RenderDiagramInputSchema.safeParse({ kind: "plantuml", source: "x" }).success,
  ).toBe(false);
  expect(RenderDiagramInputSchema.safeParse({ kind: "dot", source: "" }).success).toBe(
    false,
  );
  expect(
    RenderDiagramInputSchema.safeParse({ kind: "dot", source: "x".repeat(20_001) })
      .success,
  ).toBe(false);
  expect(
    RenderDiagramInputSchema.safeParse({ kind: "dot", source: "x", scale: 2 }).success,
  ).toBe(false);
});
