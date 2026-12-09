import { expect, test } from "bun:test";

import { ResumeInputSchema } from "./resume.schema.ts";

test("a resume names the agent and nothing unknown", () => {
  expect(ResumeInputSchema.safeParse({ agent: "lane" }).success).toBe(true);
  expect(ResumeInputSchema.safeParse({ agent: "" }).success).toBe(false);
  expect(ResumeInputSchema.safeParse({ agent: "lane", extra: 1 }).success).toBe(false);
});
