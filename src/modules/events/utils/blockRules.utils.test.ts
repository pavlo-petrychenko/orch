import { describe, expect, test } from "bun:test";

import { CREATABLE_KINDS } from "@/modules/events/constants/events.constants.ts";
import { KIND_RULES } from "@/modules/events/constants/kindRules.constants.ts";
import { BlocksSchema, type Block } from "@/modules/events/schemas/blocks.schema.ts";
import { EVENT_KINDS } from "@/modules/journal/index.ts";

import {
  checkRequiredBlocks,
  imageIdsOf,
  missingImagesMessage,
  missingSlots,
  optionsOf,
  requiredText,
} from "./blockRules.utils.ts";

const IMAGE_ID = "0123456789abcdef.png";

const BLOCK = {
  text: { type: "text", text: "why it waits" },
  bullets: { type: "bullets", items: ["did a", "did b"] },
  options: {
    type: "options",
    items: [
      { key: "A", label: "Postgres", detail: "keeps joins", rec: true },
      { key: "B", label: "Mongo", detail: "keeps flexibility" },
    ],
  },
  links: { type: "links", items: [{ kind: "pr", label: "PR 1", url: "https://x/1" }] },
  image: { type: "image", imageId: IMAGE_ID, caption: "the flow" },
  table: { type: "table", cols: ["a"], rows: [["1"]] },
  code: { type: "code", lang: "sh", text: "make deploy" },
} as const satisfies Record<string, Block>;

type BlockName = keyof typeof BLOCK;

function blocks(...types: readonly BlockName[]): readonly Block[] {
  return types.map((type) => BLOCK[type]);
}

const optionsAccepted = (items: readonly object[]) =>
  BlocksSchema.safeParse([{ type: "options", items }]).success;

function optionItem(key: string, rec: boolean | null = null) {
  const base = { key, label: "l", detail: "d" };
  return rec === null ? base : { ...base, rec };
}

describe("required blocks per kind", () => {
  const ENOUGH = {
    question: ["text", "options"],
    go: ["bullets", "text", "options"],
    review: ["text", "links", "bullets", "image"],
    manual_action: ["text", "code"],
    general: ["text"],
    fyi: ["text"],
  } as const satisfies Record<(typeof CREATABLE_KINDS)[number], readonly BlockName[]>;

  test.each(CREATABLE_KINDS)("%s accepts exactly its required blocks", (kind) => {
    expect(checkRequiredBlocks(kind, blocks(...ENOUGH[kind]))).toEqual({
      ok: true,
      value: null,
    });
  });

  test.each([
    ["question", ["text"], "options"],
    ["question", ["options"], "text"],
    ["go", ["text", "options"], "bullets"],
    ["review", ["text", "links", "bullets"], "image or table"],
    ["review", ["links", "bullets", "table"], "text"],
    ["manual_action", ["text"], "code or bullets"],
    ["general", ["bullets"], "text"],
  ] as const)("a %s event with %j is refused, naming %s", (kind, given, missing) => {
    const result = checkRequiredBlocks(kind, blocks(...given));

    expect(missingSlots(kind, blocks(...given))).toContain(missing);
    expect(result.ok).toBe(false);
    expect(result.ok ? "" : result.error).toContain(`missing: ${missing}`);
  });

  test("the refusal says the kind, what was given and what each block is for", () => {
    const result = checkRequiredBlocks("question", blocks("text"));

    expect(result).toEqual({
      ok: false,
      error: `a "question" event needs text + options; missing: options (you gave: text). ${KIND_RULES.question.note} Add the missing block and call again.`,
    });
  });

  test("an image or a table fills the evidence slot of a review", () => {
    expect(missingSlots("review", blocks("text", "links", "bullets", "table"))).toEqual(
      [],
    );
    expect(missingSlots("review", blocks("text", "links", "bullets", "image"))).toEqual(
      [],
    );
  });

  test("every kind is described and the system kinds are not creatable", () => {
    expect(Object.keys(KIND_RULES).toSorted()).toEqual([...EVENT_KINDS].toSorted());
    expect(CREATABLE_KINDS).not.toContain("permission");
    expect(CREATABLE_KINDS).not.toContain("plan_review");
    expect(requiredText("review")).toBe("text + links + bullets + image or table");
    expect(requiredText("plan_review")).toBe("none");
  });
});

describe("block helpers", () => {
  test("the missing-image refusal names the ids and the tools that make images", () => {
    expect(missingImagesMessage(["a.png"])).toBe(
      "image a.png is not in the store; make it with orch_render_diagram or orch_attach_image first",
    );
    expect(missingImagesMessage(["a.png", "b.png"])).toBe(
      "image a.png, b.png are not in the store; make them with orch_render_diagram or orch_attach_image first",
    );
  });

  test("image ids and options are read from the blocks", () => {
    const list = blocks("text", "image", "options");

    expect(imageIdsOf(list)).toEqual([IMAGE_ID]);
    expect(optionsOf(list).map((option) => option.key)).toEqual(["A", "B"]);
    expect(optionsOf(blocks("text"))).toEqual([]);
  });
});

describe("block schemas", () => {
  test("an options block needs 2 to 4 different keys and at most one rec", () => {
    expect(optionsAccepted([optionItem("A"), optionItem("B")])).toBe(true);
    expect(optionsAccepted([optionItem("A")])).toBe(false);
    expect(optionsAccepted([optionItem("A"), optionItem("a")])).toBe(false);
    expect(optionsAccepted([optionItem("A", true), optionItem("B", true)])).toBe(false);
    expect(optionsAccepted(["A", "B", "C", "D", "E"].map((key) => optionItem(key)))).toBe(
      false,
    );
  });

  test("an unknown block type, an extra field and a bad image id are refused", () => {
    expect(BlocksSchema.safeParse([{ type: "poem", text: "x" }]).success).toBe(false);
    expect(
      BlocksSchema.safeParse([{ type: "text", text: "x", color: "red" }]).success,
    ).toBe(false);
    expect(
      BlocksSchema.safeParse([{ type: "image", imageId: "nope", caption: "c" }]).success,
    ).toBe(false);
    expect(BlocksSchema.safeParse([]).success).toBe(false);
  });

  test("every block type of the contract parses", () => {
    const all = [
      { type: "text", text: "t", tone: "red" },
      { type: "bullets", items: ["a"] },
      { type: "image", imageId: IMAGE_ID, caption: "c" },
      { type: "table", cols: ["a"], rows: [["1"]], hi: 0, widths: [1] },
      { type: "code", text: "ls" },
      {
        type: "diff_summary",
        total: "+3 -1",
        files: [{ path: "a.ts", added: 3, removed: 1 }],
      },
      { type: "links", items: [{ kind: "pr", label: "l", url: "https://x" }] },
      {
        type: "pr_stack",
        base: "master",
        prs: [{ number: 1, role: "api", ci: "green", review: "approved" }],
      },
      { type: "timeline", steps: [{ at: "12:00", label: "start", status: "done" }] },
      {
        type: "compare",
        rows: [
          { label: "a", value: 1 },
          { label: "b", value: 2 },
        ],
      },
    ];

    const parsed = BlocksSchema.safeParse(all);

    expect(parsed.success).toBe(true);
    expect(parsed.success ? parsed.data[4] : null).toMatchObject({ lang: "sh" });
  });
});
