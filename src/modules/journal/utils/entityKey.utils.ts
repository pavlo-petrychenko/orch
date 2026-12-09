import { ENTITY_KINDS } from "@/modules/journal/constants/journal.constants.ts";

export type EntityKind = (typeof ENTITY_KINDS)[number];

export type EntityRef = { readonly kind: EntityKind; readonly id: string };

export function entityKey(kind: EntityKind, id: string): string {
  return `${kind}:${id}`;
}

/** `wake:wk-12` as `{kind: "wake", id: "wk-12"}`; null for an unknown kind. */
export function parseEntityKey(key: string): EntityRef | null {
  const colon = key.indexOf(":");
  if (colon <= 0) return null;
  const kind = ENTITY_KINDS.find((candidate) => candidate === key.slice(0, colon));
  const id = key.slice(colon + 1);
  if (kind === undefined || id === "") return null;
  return { kind, id };
}
