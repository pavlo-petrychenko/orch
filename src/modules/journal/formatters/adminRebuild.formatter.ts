import type { AdminRebuildOutput } from "@/modules/journal/schemas/adminRebuild.schema.ts";

export function formatAdminRebuild(output: AdminRebuildOutput): readonly string[] {
  return [
    `replayed ${output.events} events: ${output.orchestrators} orchestrators, ${output.wakes} wakes, ${output.chains} ack chains, ${output.terminals} terminals, ${output.agents} agents, ${output.queueEvents} queue events`,
  ];
}
