import type { JsonRecord } from "@/core/types/json.typedefs.ts";
import type { PlanStatus } from "@/modules/journal/index.ts";
import {
  PLAN_LINK_KIND,
  PLAN_LINK_LABEL,
  TITLE_CHARS,
} from "@/modules/planReview/constants/planReview.constants.ts";

/** A title as one short line: a plan's own title may be long or hold line breaks. */
export function shortTitle(title: string): string {
  const flat = title.replaceAll(/\s+/g, " ").trim();
  return flat.length > TITLE_CHARS ? `${flat.slice(0, TITLE_CHARS - 1)}…` : flat;
}

/** What the event's queue line says: which version waits, and who sent it. */
export function planLine(version: number, by: string): string {
  return `plan v${version} from ${by} waits for review`;
}

/** The blocks of a plan event: one sentence and the link that opens the plan. */
export function planBlocks(version: number, by: string, url: string): JsonRecord[] {
  return [
    {
      type: "text",
      text: `Version ${version} of the plan, sent by ${by}, waits for a decision.`,
    },
    {
      type: "links",
      items: [{ kind: PLAN_LINK_KIND, label: PLAN_LINK_LABEL, url }],
    },
  ];
}

const DECISION_WORDS = {
  approved: "approved",
  changes_requested: "sent back with changes requested",
  rejected: "rejected",
} as const satisfies Record<Exclude<PlanStatus, "pending">, string>;

/** The wake that tells the orchestrator how plan review decided. */
export function decisionText(
  owner: string,
  title: string,
  version: number,
  status: Exclude<PlanStatus, "pending">,
): string {
  return `${owner}'s plan ${shortTitle(title)} v${version} was ${DECISION_WORDS[status]}`;
}

/** The wake that asks an orchestrator to review a plan before the person sees it. */
export function reviewFirstText(
  owner: string,
  title: string,
  version: number,
  eventId: string,
  reviewId: string,
  minutes: number,
  person: string,
): string {
  return `${owner}'s plan ${shortTitle(title)} v${version} waits for your review first: read it with the plan_review tools (review ${reviewId}), comment, then run orch plans forward ${eventId} to send it to ${person}; it goes by itself in ${minutes} min`;
}
