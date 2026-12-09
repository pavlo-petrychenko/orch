import type { BLOCK_TYPES } from "@/modules/events/constants/events.constants.ts";

export type BlockType = (typeof BLOCK_TYPES)[number];

/** What an event of one kind must hold. Each entry of `requires` is one slot: the event
 * needs at least one block whose type is in it, so `["image", "table"]` is "an image or
 * a table". `note` tells the writer what each block is for. */
export type KindRule = {
  readonly requires: readonly (readonly BlockType[])[];
  readonly note: string;
};
