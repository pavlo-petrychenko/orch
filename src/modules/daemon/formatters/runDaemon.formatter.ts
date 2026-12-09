import type { RunDaemonOutput } from "@/modules/daemon/schemas/runDaemon.schema.ts";

export function formatRunDaemon(output: RunDaemonOutput): readonly string[] {
  return [`orchd (pid ${output.pid}) stopped by ${output.stoppedBy}`];
}
