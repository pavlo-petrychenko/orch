import { expect, test } from "bun:test";

import { AttachImageInputSchema } from "./attachImage.schema.ts";

test("attach_image takes a path and nothing else", () => {
  expect(AttachImageInputSchema.safeParse({ path: "/tmp/a.png" }).success).toBe(true);
  expect(AttachImageInputSchema.safeParse({ path: "" }).success).toBe(false);
  expect(AttachImageInputSchema.safeParse({ path: "/a", dataBase64: "x" }).success).toBe(
    false,
  );
});
