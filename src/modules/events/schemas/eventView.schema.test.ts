import { expect, test } from "bun:test";

import { EventSummarySchema, EventViewSchema } from "./eventView.schema.ts";

const SUMMARY = {
  id: "ev_1",
  kind: "question",
  priority: 1,
  state: "open",
  title: "t",
  from: "main / lane",
  createdAt: 5,
  asks: 0,
  plan: null,
};

test("a summary is the queue line, a view adds the content and the thread", () => {
  expect(EventSummarySchema.safeParse(SUMMARY).success).toBe(true);
  expect(EventSummarySchema.safeParse({ ...SUMMARY, priority: 4 }).success).toBe(false);
  expect(EventViewSchema.safeParse(SUMMARY).success).toBe(false);
});
