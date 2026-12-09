import type { PingOutput } from "@/modules/meta/schemas/ping.schema.ts";

function formatDuration(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) return `${hours}h ${minutes}m ${seconds}s`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}

export function formatPing(output: PingOutput): readonly string[] {
  return [
    `orchd ${output.version} up ${formatDuration(output.uptimeMs)} (pid ${output.pid}, protocol ${output.protocol})`,
  ];
}
