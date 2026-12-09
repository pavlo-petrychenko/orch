import type {
  PlanReviewApi,
  PlanReviewApiError,
  PlanReviewRecord,
  PlanVersionText,
} from "@/gateways/planReviewApi/planReviewApi.typedefs.ts";

export type PlanReviewApiFake = PlanReviewApi & {
  /** Puts a review on the fake server, as a submit would. */
  readonly add: (review: PlanReviewRecord) => void;
  /** Sets the text a version has; one that was not set reads as a heading-less page. */
  readonly setText: (projectKey: string, version: number, text: PlanVersionText) => void;
  /** Makes every call fail, or (null) work again. */
  readonly failWith: (error: PlanReviewApiError | null) => void;
  /** Every call so far: `reviews terminal=t1`, `reviews project=k`, `text k v2`. */
  readonly calls: () => readonly string[];
};

/** A `PlanReviewApi` over reviews in memory, newest first as the real one answers. */
export function makePlanReviewApiFake(): PlanReviewApiFake {
  const reviews: PlanReviewRecord[] = [];
  const texts = new Map<string, PlanVersionText>();
  const calls: string[] = [];
  let failing: PlanReviewApiError | null = null;
  return {
    reviews: (_serverFile, filter) => {
      calls.push(
        "terminal" in filter
          ? `reviews terminal=${filter.terminal}`
          : `reviews project=${filter.project}`,
      );
      if (failing !== null) return Promise.resolve({ ok: false, error: failing });
      const matching = reviews.filter((review) =>
        "terminal" in filter
          ? review.terminal === filter.terminal
          : review.projectKey === filter.project,
      );
      return Promise.resolve({
        ok: true,
        value: matching.toSorted((a, b) => b.createdAt - a.createdAt),
      });
    },
    versionText: (_serverFile, projectKey, version) => {
      calls.push(`text ${projectKey} v${version}`);
      if (failing !== null) return Promise.resolve({ ok: false, error: failing });
      const text = texts.get(`${projectKey}#${version}`) ?? {
        rootTitle: null,
        markdown: null,
      };
      return Promise.resolve({ ok: true, value: text });
    },
    add: (review) => void reviews.push(review),
    setText: (projectKey, version, text) =>
      void texts.set(`${projectKey}#${version}`, text),
    failWith: (error) => {
      failing = error;
    },
    calls: () => calls,
  };
}
