import type { Result } from "@/core/types/result.typedefs.ts";
import { err, ok } from "@/core/utils/result.utils.ts";
import { MAX_LINE_CHARS } from "@/modules/events/constants/events.constants.ts";
import { KIND_RULES } from "@/modules/events/constants/kindRules.constants.ts";
import type { Block } from "@/modules/events/schemas/blocks.schema.ts";
import type { QueueEventKind } from "@/modules/journal/index.ts";

function slotText(slot: readonly string[]): string {
  return slot.join(" or ");
}

/** The blocks of one kind as a sentence: `text + options`. */
export function requiredText(kind: QueueEventKind): string {
  const { requires } = KIND_RULES[kind];
  return requires.length === 0 ? "none" : requires.map(slotText).join(" + ");
}

/** The slots of `kind` that no block fills, each as "image or table". */
export function missingSlots(
  kind: QueueEventKind,
  blocks: readonly Block[],
): readonly string[] {
  const present = new Set(blocks.map((block) => block.type));
  return KIND_RULES[kind].requires
    .filter((slot) => !slot.some((type) => present.has(type)))
    .map(slotText);
}

/** Refuses an event that lacks a block its kind needs, with the words an agent can act
 * on: what is missing, what it was given, and what each block is for. */
export function checkRequiredBlocks(
  kind: QueueEventKind,
  blocks: readonly Block[],
): Result<null, string> {
  const missing = missingSlots(kind, blocks);
  if (missing.length === 0) return ok(null);
  const given = [...new Set(blocks.map((block) => block.type))].join(", ");
  return err(
    `a "${kind}" event needs ${requiredText(kind)}; missing: ${missing.join(", ")} (you gave: ${given}). ${KIND_RULES[kind].note} Add the missing block and call again.`,
  );
}

/** The ids of the images the blocks point at, for the check that each one exists. */
export function imageIdsOf(blocks: readonly Block[]): readonly string[] {
  return blocks.flatMap((block) => (block.type === "image" ? [block.imageId] : []));
}

/** The refusal for image blocks that name files the store does not hold. */
export function missingImagesMessage(ids: readonly string[]): string {
  return `image ${ids.join(", ")} ${ids.length === 1 ? "is" : "are"} not in the store; make ${ids.length === 1 ? "it" : "them"} with orch_render_diagram or orch_attach_image first`;
}

/** The options of the event's `options` block, if it has one. */
export function optionsOf(blocks: readonly Block[]) {
  for (const block of blocks) {
    if (block.type === "options") return block.items;
  }
  return [];
}

/** The one-line reason when the writer gave none: the start of the first text block. */
export function defaultLine(blocks: readonly Block[]): string {
  for (const block of blocks) {
    if (block.type !== "text") continue;
    const flat = block.text.replaceAll(/\s+/g, " ").trim();
    return flat.length > MAX_LINE_CHARS ? `${flat.slice(0, MAX_LINE_CHARS - 1)}…` : flat;
  }
  return "";
}
