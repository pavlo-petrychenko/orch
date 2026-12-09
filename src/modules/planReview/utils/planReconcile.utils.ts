import type { PlanStatus } from "@/modules/journal/index.ts";

/** A plan key is `<worktree>.p-<6 hex>`; the id after the dot is the plan's. A project
 * with no such suffix is the worktree's older single plan, and its key is its id. This
 * is the id agent-plan-review writes in its log, so both paths share one dedupe key. */
const PLAN_KEY = /^.+\.(p-[0-9a-f]{6})$/;

/** The id of the plan a review belongs to. */
export function planIdOf(projectKey: string): string {
  return PLAN_KEY.exec(projectKey)?.[1] ?? projectKey;
}

/** What picks the newest version of a plan out of its reviews. */
type Versioned = {
  readonly projectKey: string;
  readonly version: number;
  readonly createdAt: number;
};

/** The newest version of each plan, whatever the older ones say: a version that a newer
 * one replaced stays `pending` in plan review for good. */
export function newestPerPlan<T extends Versioned>(reviews: readonly T[]): readonly T[] {
  const newest = new Map<string, T>();
  for (const review of reviews) {
    const id = planIdOf(review.projectKey);
    const best = newest.get(id);
    if (best === undefined || isNewer(review, best)) newest.set(id, review);
  }
  return [...newest.values()];
}

/** The review sent last, whatever plan, version or status it has; null for none. */
export function newestSubmission<T extends { readonly createdAt: number }>(
  reviews: readonly T[],
): T | null {
  return reviews.reduce<T | null>(
    (best, review) =>
      best === null || review.createdAt > best.createdAt ? review : best,
    null,
  );
}

function isNewer(a: Versioned, b: Versioned): boolean {
  return a.version === b.version ? a.createdAt > b.createdAt : a.version > b.version;
}

const HEADING = /^#{1,6}[ \t]+(.+?)[ \t]*#*[ \t]*$/m;

/** What the log would call the plan: its root page title, else the first heading of its
 * text, else the project key. */
export function titleOf(
  text: { readonly rootTitle: string | null; readonly markdown: string | null } | null,
  projectKey: string,
): string {
  const root = text?.rootTitle?.trim();
  if (root !== undefined && root !== "") return root;
  const heading = text?.markdown === null ? null : HEADING.exec(text?.markdown ?? "");
  return heading?.[1]?.trim() || projectKey;
}

/** What a rejected review means for the queue. plan review's reject is "changes
 * requested" unless the plan was deleted under the review. */
export function decisionOf(review: {
  readonly status: string;
  readonly reason: string | null;
}): Exclude<PlanStatus, "pending"> {
  if (review.status === "approved") return "approved";
  return review.reason?.includes("was deleted in the review UI") === true
    ? "rejected"
    : "changes_requested";
}
