import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";

/** `unavailable`: the server is not running (no `server.json`, or nothing answers); the
 * caller waits and tries later. `failed`: it answered, but not with what was expected. */
export type PlanReviewApiError = {
  readonly kind: "unavailable" | "failed";
  readonly message: string;
};

export type PlanReviewApiStatus = "pending" | "approved" | "rejected";

/** One review as the server keeps it. A plan has many: each version asks once, and an
 * old version that a newer one replaced may still say `pending`. */
export type PlanReviewRecord = {
  readonly reviewId: string;
  readonly projectKey: string;
  readonly version: number;
  readonly status: PlanReviewApiStatus;
  /** The Herdr terminal that submitted it, when known. */
  readonly terminal: string | null;
  readonly cwd: string;
  readonly createdAt: number;
  /** The page that opens this review in the browser. */
  readonly url: string;
  /** Why it was rejected, when it was. */
  readonly reason: string | null;
};

/** What names a version: the title of its root page, or for a single-page version its
 * markdown (the caller finds the first heading). Both null when the server has neither. */
export type PlanVersionText = {
  readonly rootTitle: string | null;
  readonly markdown: string | null;
};

export type PlanReviewFilter =
  | { readonly terminal: string }
  | { readonly project: string };

/** agent-plan-review's local HTTP API, read only. The port is read from its
 * `server.json` on every call, so a restarted server is found again. Nothing here ever
 * writes to that tool. */
export type PlanReviewApi = {
  /** Every review that matches, newest first. */
  readonly reviews: (
    serverFile: AbsPath,
    filter: PlanReviewFilter,
  ) => Promise<Result<readonly PlanReviewRecord[], PlanReviewApiError>>;
  readonly versionText: (
    serverFile: AbsPath,
    projectKey: string,
    version: number,
  ) => Promise<Result<PlanVersionText, PlanReviewApiError>>;
};
