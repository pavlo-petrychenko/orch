import { expect, test } from "bun:test";

import { BlocksSchema, blocksToJson } from "./blocks.schema.ts";

test("at least one and at most 12 blocks", () => {
  const text = { type: "text", text: "x" };

  expect(BlocksSchema.safeParse([]).success).toBe(false);
  expect(BlocksSchema.safeParse(Array.from({ length: 12 }, () => text)).success).toBe(
    true,
  );
  expect(BlocksSchema.safeParse(Array.from({ length: 13 }, () => text)).success).toBe(
    false,
  );
});

test("blocks are kept as plain JSON with their defaults filled in", () => {
  const parsed = BlocksSchema.parse([{ type: "code", text: "ls" }]);

  expect(blocksToJson(parsed)).toEqual([{ type: "code", text: "ls", lang: "sh" }]);
});

test("a block that is too long, a bad image id and a table with ragged rows are refused", () => {
  expect(BlocksSchema.safeParse([{ type: "text", text: "x".repeat(5000) }]).success).toBe(
    false,
  );
  expect(
    BlocksSchema.safeParse([{ type: "image", imageId: "../x.png", caption: "c" }])
      .success,
  ).toBe(false);
  expect(
    BlocksSchema.safeParse([{ type: "table", cols: ["a", "b"], rows: [["1"]] }]).success,
  ).toBe(false);
});
