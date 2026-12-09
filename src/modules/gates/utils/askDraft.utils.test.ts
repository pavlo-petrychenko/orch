import { expect, test } from "bun:test";

import { askDraft } from "./askDraft.utils.ts";

const TWO_CHOICES = {
  questions: [
    {
      question: "Rebase on master or on the stack?",
      header: "Base",
      options: [
        { label: "master", description: "the safe default" },
        { label: "the stack", description: "keeps the parent PR" },
      ],
    },
  ],
};

test("a question with choices becomes a P2 question event whose options are those choices", () => {
  expect(askDraft(TWO_CHOICES, "lane", "ask:t1:abc")).toEqual([
    {
      kind: "question",
      priority: 2,
      title: "Rebase on master or on the stack?",
      line: "lane asked with AskUserQuestion",
      blocks: [
        { type: "text", text: "Rebase on master or on the stack?" },
        {
          type: "options",
          items: [
            { key: "A", label: "master", detail: "the safe default" },
            { key: "B", label: "the stack", detail: "keeps the parent PR" },
          ],
        },
      ],
      dedupeKey: "ask:t1:abc:0",
      permission: null,
    },
  ]);
});

test("fewer than two choices read as a yes or no; more than four are cut to four", () => {
  const none = askDraft({ questions: [{ question: "Merge?" }] }, "lane", "k");
  const many = askDraft(
    {
      questions: [
        {
          question: "Which?",
          options: ["a", "b", "c", "d", "e"].map((label) => ({ label })),
        },
      ],
    },
    "lane",
    "k",
  );

  expect(none[0]?.blocks[1]).toMatchObject({
    items: [
      { key: "A", label: "Yes" },
      { key: "B", label: "No" },
    ],
  });
  expect(many[0]?.blocks[1]).toMatchObject({
    items: [
      { key: "A", label: "a" },
      { key: "B", label: "b" },
      { key: "C", label: "c" },
      { key: "D", label: "d" },
    ],
  });
});

test("each of several questions is its own event with its own title, text, options and key", () => {
  const drafts = askDraft(
    {
      questions: [
        {
          question: "Rebase on master or on the stack?",
          header: "Base",
          options: [{ label: "master" }, { label: "the stack" }],
        },
        { question: "Squash?", header: "Squash" },
        {
          question: "Which lane first?",
          options: [{ label: "ui" }, { label: "api" }, { label: "docs" }],
        },
      ],
    },
    "lane",
    "ask:t1:abc",
  );

  expect(drafts.map((draft) => draft.title)).toEqual([
    "Q1 (Base): Rebase on master or on the stack?",
    "Q2 (Squash): Squash?",
    "Q3: Which lane first?",
  ]);
  expect(drafts.map((draft) => draft.dedupeKey)).toEqual([
    "ask:t1:abc:0",
    "ask:t1:abc:1",
    "ask:t1:abc:2",
  ]);
  expect(drafts.map((draft) => draft.blocks[0])).toEqual([
    { type: "text", text: "Rebase on master or on the stack?" },
    { type: "text", text: "Squash?" },
    { type: "text", text: "Which lane first?" },
  ]);
  expect(drafts.map((draft) => draft.blocks[1])).toMatchObject([
    {
      items: [
        { key: "A", label: "master" },
        { key: "B", label: "the stack" },
      ],
    },
    {
      items: [
        { key: "A", label: "Yes" },
        { key: "B", label: "No" },
      ],
    },
    {
      items: [
        { key: "A", label: "ui" },
        { key: "B", label: "api" },
        { key: "C", label: "docs" },
      ],
    },
  ]);
});

test("a call with no readable question is still one valid event", () => {
  const [empty, ...rest] = askDraft({}, "lane", "k");

  expect(rest).toEqual([]);
  expect(empty?.title).toBe("A question");
  expect(empty?.blocks[0]).toEqual({
    type: "text",
    text: "(the question had no text)",
  });
});
