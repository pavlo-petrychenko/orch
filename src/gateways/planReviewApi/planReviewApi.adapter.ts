import { readFile } from "node:fs/promises";

import {
  PlanReviewApiReviewsSchema,
  PlanReviewApiVersionSchema,
  PlanReviewServerFileSchema,
} from "@/core/schemas/planReviewApi.schema.ts";
import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";

import { REQUEST_TIMEOUT_MS } from "./planReviewApi.constants.ts";
import type {
  PlanReviewApi,
  PlanReviewApiError,
  PlanReviewFilter,
  PlanReviewRecord,
  PlanVersionText,
} from "./planReviewApi.typedefs.ts";

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

function failure(
  kind: PlanReviewApiError["kind"],
  message: string,
): Result<never, PlanReviewApiError> {
  return { ok: false, error: { kind, message } };
}

/** The address of a review's page, as agent-plan-review writes it in its own log. */
function reviewUrl(
  origin: string,
  projectKey: string,
  version: number,
  reviewId: string,
): string {
  return `${origin}/?project=${encodeURIComponent(projectKey)}&version=${version}&review=${reviewId}`;
}

/** The real `PlanReviewApi`: GET requests to `http://localhost:<port>/api`. */
export class PlanReviewApiAdapter implements PlanReviewApi {
  constructor(private readonly fetchImpl: FetchLike = fetch) {}

  async reviews(
    serverFile: AbsPath,
    filter: PlanReviewFilter,
  ): Promise<Result<readonly PlanReviewRecord[], PlanReviewApiError>> {
    const query =
      "terminal" in filter
        ? `terminal=${encodeURIComponent(filter.terminal)}`
        : `project=${encodeURIComponent(filter.project)}`;
    const got = await this.get(serverFile, `/api/reviews?${query}`);
    if (!got.ok) return got;
    const parsed = PlanReviewApiReviewsSchema.safeParse(got.value.body);
    if (!parsed.success) {
      return failure("failed", "the reviews list is not in the shape orch expects");
    }
    return {
      ok: true,
      value: parsed.data.map((review) => ({
        reviewId: review.id,
        projectKey: review.projectKey,
        version: review.version,
        status: review.status,
        terminal: review.agent?.terminal ?? null,
        cwd: review.cwd,
        createdAt: Date.parse(review.createdAt) || 0,
        url: reviewUrl(got.value.origin, review.projectKey, review.version, review.id),
        reason: review.reason ?? null,
      })),
    };
  }

  async versionText(
    serverFile: AbsPath,
    projectKey: string,
    version: number,
  ): Promise<Result<PlanVersionText, PlanReviewApiError>> {
    const path = `/api/projects/${encodeURIComponent(projectKey)}/versions/${version}`;
    const got = await this.get(serverFile, path);
    if (!got.ok) return got;
    const parsed = PlanReviewApiVersionSchema.safeParse(got.value.body);
    if (!parsed.success) {
      return failure("failed", "the plan version is not in the shape orch expects");
    }
    const manifest = parsed.data.manifest;
    const rootTitle =
      manifest?.docs.find((doc) => doc.slug === manifest.root)?.title ?? null;
    return { ok: true, value: { rootTitle, markdown: parsed.data.markdown ?? null } };
  }

  private async get(
    serverFile: AbsPath,
    path: string,
  ): Promise<Result<{ origin: string; body: unknown }, PlanReviewApiError>> {
    const port = await this.port(serverFile);
    if (!port.ok) return port;
    const origin = `http://localhost:${port.value}`;
    try {
      const response = await this.fetchImpl(`${origin}${path}`, {
        method: "GET",
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (!response.ok) {
        return failure(
          "failed",
          `plan review answered ${response.status} to GET ${path}`,
        );
      }
      return { ok: true, value: { origin, body: await response.json() } };
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      return failure("unavailable", `plan review at ${origin} did not answer: ${reason}`);
    }
  }

  private async port(serverFile: AbsPath): Promise<Result<number, PlanReviewApiError>> {
    let text: string;
    try {
      text = await readFile(serverFile, "utf-8");
    } catch {
      return failure("unavailable", `plan review is not running: no ${serverFile}`);
    }
    try {
      const parsed = PlanReviewServerFileSchema.safeParse(JSON.parse(text));
      if (parsed.success) return { ok: true, value: parsed.data.port };
    } catch {
      // Falls through: a half-written file is the same as a file with no port.
    }
    return failure("unavailable", `${serverFile} holds no port`);
  }
}
