import { z } from "zod";

/** Paths may start with `~`. With `remove`, everything recorded is taken out again. */
export const InstallInputSchema = z.strictObject({
  settingsFile: z.string().min(1).nullable().default(null),
  mcpFile: z.string().min(1).nullable().default(null),
  binary: z.string().min(1).nullable().default(null),
  launchd: z.boolean().default(false),
  launchdDir: z.string().min(1).nullable().default(null),
  remove: z.boolean().default(false),
});

export const InstallOutputSchema = z.object({
  action: z.enum(["installed", "removed"]),
  changes: z.array(z.string()),
});

export type InstallInput = z.infer<typeof InstallInputSchema>;
export type InstallOutput = z.infer<typeof InstallOutputSchema>;
