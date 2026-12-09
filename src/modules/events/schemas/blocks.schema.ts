import { z } from "zod";

import { JsonRecordSchema } from "@/core/schemas/json.schema.ts";
import type { JsonRecord } from "@/core/types/json.typedefs.ts";
import {
  IMAGE_ID_PATTERN,
  MAX_BLOCKS,
} from "@/modules/events/constants/events.constants.ts";

const title = z.string().max(80).optional();

const TextBlockSchema = z.strictObject({
  type: z.literal("text"),
  title,
  tone: z.enum(["normal", "red"]).optional(),
  text: z.string().min(1).max(2000),
});

const BulletsBlockSchema = z.strictObject({
  type: z.literal("bullets"),
  title,
  items: z.array(z.string().min(1).max(300)).min(1).max(10),
});

const ImageBlockSchema = z.strictObject({
  type: z.literal("image"),
  imageId: z
    .string()
    .regex(IMAGE_ID_PATTERN, "an image id from render_diagram or attach_image"),
  caption: z.string().min(1).max(120),
});

const TableBlockSchema = z
  .strictObject({
    type: z.literal("table"),
    title,
    cols: z.array(z.string()).min(1).max(6),
    rows: z.array(z.array(z.string())).max(12),
    hi: z.number().int().nonnegative().optional(),
    widths: z.array(z.number().positive()).optional(),
  })
  .refine((block) => block.rows.every((row) => row.length === block.cols.length), {
    message: "every table row needs one cell per column",
  });

const CodeBlockSchema = z.strictObject({
  type: z.literal("code"),
  title,
  lang: z.string().default("sh"),
  text: z.string().min(1).max(4000),
});

const DiffSummaryBlockSchema = z.strictObject({
  type: z.literal("diff_summary"),
  title,
  total: z.string(),
  files: z
    .array(
      z.strictObject({
        path: z.string().min(1),
        added: z.number().int().nonnegative(),
        removed: z.number().int().nonnegative(),
      }),
    )
    .max(8),
});

const OptionSchema = z.strictObject({
  key: z.string().min(1).max(3),
  label: z.string().min(1).max(60),
  short: z.string().max(20).optional(),
  detail: z.string().max(300),
  rec: z.boolean().optional(),
});

const OptionsBlockSchema = z
  .strictObject({
    type: z.literal("options"),
    items: z.array(OptionSchema).min(2).max(4),
  })
  .refine(
    (block) =>
      new Set(block.items.map((item) => item.key.toLowerCase())).size ===
      block.items.length,
    {
      message: "option keys must be different",
    },
  )
  .refine((block) => block.items.filter((item) => item.rec === true).length <= 1, {
    message: "mark at most one option rec",
  });

const LinksBlockSchema = z.strictObject({
  type: z.literal("links"),
  items: z
    .array(
      z.strictObject({
        kind: z.string().max(12),
        label: z.string().min(1).max(60),
        url: z.string().min(1),
      }),
    )
    .min(1)
    .max(8),
});

const PrStackBlockSchema = z.strictObject({
  type: z.literal("pr_stack"),
  title,
  base: z.string(),
  prs: z
    .array(
      z.strictObject({
        number: z.number().int().positive(),
        role: z.string(),
        ci: z.string(),
        review: z.string(),
      }),
    )
    .min(1)
    .max(8),
  note: z.string().optional(),
});

const TimelineBlockSchema = z.strictObject({
  type: z.literal("timeline"),
  title,
  steps: z
    .array(
      z.strictObject({
        at: z.string(),
        label: z.string(),
        note: z.string().optional(),
        status: z.enum(["done", "fail", "wait", "todo"]),
      }),
    )
    .min(1)
    .max(8),
});

const CompareBlockSchema = z.strictObject({
  type: z.literal("compare"),
  title,
  rows: z
    .array(
      z.strictObject({
        label: z.string(),
        value: z.number(),
        note: z.string().optional(),
      }),
    )
    .min(2)
    .max(5),
});

/** One content block of an event, as the agent writes it and the UI draws it. */
export const BlockSchema = z.discriminatedUnion("type", [
  TextBlockSchema,
  BulletsBlockSchema,
  ImageBlockSchema,
  TableBlockSchema,
  CodeBlockSchema,
  DiffSummaryBlockSchema,
  OptionsBlockSchema,
  LinksBlockSchema,
  PrStackBlockSchema,
  TimelineBlockSchema,
  CompareBlockSchema,
]);

export const BlocksSchema = z.array(BlockSchema).min(1).max(MAX_BLOCKS);

export type Block = z.infer<typeof BlockSchema>;
export type OptionsBlock = Extract<Block, { type: "options" }>;

const StoredBlocksSchema = z.array(JsonRecordSchema);

/** The blocks as the journal keeps them: plain JSON, with the defaults filled in. */
export function blocksToJson(blocks: readonly Block[]): JsonRecord[] {
  return StoredBlocksSchema.parse(blocks);
}
