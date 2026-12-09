import { z } from "zod";

/** The one part of `install.json` the gates read: the hook commands `orch install`
 * wrote, each `<orch> hook <Event>`, which name the binary by its absolute path. */
export const InstalledHooksSchema = z.object({
  files: z.array(
    z.object({
      added: z.object({
        hooks: z.array(z.object({ event: z.string(), command: z.string() })),
      }),
    }),
  ),
});
