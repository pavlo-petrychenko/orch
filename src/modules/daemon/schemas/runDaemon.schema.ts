import { z } from "zod";

export const RunDaemonInputSchema = z.strictObject({});

export const RunDaemonOutputSchema = z.object({
  pid: z.number().int(),
  socketPath: z.string(),
  stoppedBy: z.enum(["SIGINT", "SIGTERM"]),
});

export type RunDaemonInput = z.infer<typeof RunDaemonInputSchema>;
export type RunDaemonOutput = z.infer<typeof RunDaemonOutputSchema>;
