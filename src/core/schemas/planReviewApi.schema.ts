import { z } from "zod";

/** `server.json`, which agent-plan-review writes while its server runs. */
export const PlanReviewServerFileSchema = z.looseObject({
  port: z.number().int().positive(),
});

/** One review of `GET /api/reviews`. Fields orch does not read are dropped. */
export const PlanReviewApiReviewSchema = z.looseObject({
  id: z.string().min(1),
  status: z.enum(["pending", "approved", "rejected"]),
  createdAt: z.string(),
  projectKey: z.string().min(1),
  version: z.number().int().positive(),
  cwd: z.string().default(""),
  agent: z.looseObject({ terminal: z.string().min(1).optional() }).optional(),
  reason: z.string().optional(),
});

export const PlanReviewApiReviewsSchema = z.array(PlanReviewApiReviewSchema);

/** `GET /api/projects/<key>/versions/<n>`: a tree version names its root page in the
 * manifest; a single-page version carries its markdown. */
export const PlanReviewApiVersionSchema = z.looseObject({
  markdown: z.string().optional(),
  manifest: z
    .looseObject({
      root: z.string(),
      docs: z.array(z.looseObject({ slug: z.string(), title: z.string() })),
    })
    .optional(),
});
