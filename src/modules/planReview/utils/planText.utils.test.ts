import { expect, test } from "bun:test";

import {
  decisionText,
  planBlocks,
  planLine,
  reviewFirstText,
  shortTitle,
} from "./planText.utils.ts";

test("a long or broken title becomes one short line", () => {
  expect(shortTitle("Ship\n  the   plan")).toBe("Ship the plan");
  expect(shortTitle("x".repeat(200))).toHaveLength(80);
  expect(shortTitle("x".repeat(200)).endsWith("…")).toBe(true);
});

test("the queue line and blocks name the version, the sender and the link", () => {
  expect(planLine(3, "billing / lane")).toBe(
    "plan v3 from billing / lane waits for review",
  );
  expect(planBlocks(3, "billing / lane", "http://x/?review=r3")).toEqual([
    {
      type: "text",
      text: "Version 3 of the plan, sent by billing / lane, waits for a decision.",
    },
    {
      type: "links",
      items: [
        { kind: "plan_review", label: "Open in plan review", url: "http://x/?review=r3" },
      ],
    },
  ]);
});

test("golden: the three decisions read as the orchestrator will see them", () => {
  expect(decisionText("lane", "Ship it", 2, "approved")).toBe(
    "lane's plan Ship it v2 was approved",
  );
  expect(decisionText("lane", "Ship it", 2, "changes_requested")).toBe(
    "lane's plan Ship it v2 was sent back with changes requested",
  );
  expect(decisionText("lane", "Ship it", 2, "rejected")).toBe(
    "lane's plan Ship it v2 was rejected",
  );
});

test("golden: the review-first wake names the event, the review and the time limit", () => {
  expect(reviewFirstText("lane", "Ship it", 1, "ev_1", "r1", 20, "Anna")).toBe(
    "lane's plan Ship it v1 waits for your review first: read it with the plan_review tools (review r1), comment, then run orch plans forward ev_1 to send it to Anna; it goes by itself in 20 min",
  );
});
