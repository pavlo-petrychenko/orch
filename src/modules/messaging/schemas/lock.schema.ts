import { z } from "zod";

import { MAX_REASON_CHARS } from "@/modules/messaging/constants/messaging.constants.ts";

/** A lock name is a short label like `prod` or `deploy-stage`; it never holds `/`,
 * which joins it to its orchestrator in the lock's key. */
const LockNameSchema = z
  .string()
  .regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/, "use letters, digits, . _ - (at most 64)");

/** `ttl` is how long the caller keeps the lock at most, as a duration (`30m`, `2h`). */
export const LockAcquireInputSchema = z.strictObject({
  name: LockNameSchema,
  reason: z.string().min(1).max(MAX_REASON_CHARS),
  ttl: z.string().min(1),
});

export const LOCK_ACQUIRE_STATUSES = ["granted", "held", "queued"] as const;

export const LockAcquireOutputSchema = z.object({
  name: z.string(),
  status: z.enum(LOCK_ACQUIRE_STATUSES),
  holder: z.string().nullable(),
  /** Where the caller stands in line (1 is next), null when it holds the lock. */
  position: z.number().int().positive().nullable(),
  expiresAt: z.number().int().nullable(),
  message: z.string(),
});

export const LockReleaseInputSchema = z.strictObject({ name: LockNameSchema });

export const LOCK_RELEASE_STATUSES = ["released", "left_line"] as const;

export const LockReleaseOutputSchema = z.object({
  name: z.string(),
  status: z.enum(LOCK_RELEASE_STATUSES),
  /** Who has the lock now, or null when it is free. */
  holder: z.string().nullable(),
  message: z.string(),
});

export type LockAcquireInput = z.infer<typeof LockAcquireInputSchema>;
export type LockAcquireOutput = z.infer<typeof LockAcquireOutputSchema>;
export type LockReleaseInput = z.infer<typeof LockReleaseInputSchema>;
export type LockReleaseOutput = z.infer<typeof LockReleaseOutputSchema>;
