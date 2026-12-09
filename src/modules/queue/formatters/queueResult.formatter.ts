import type { QueueResult } from "@/modules/queue/schemas/queueResult.schema.ts";

export function formatQueueResult(output: QueueResult): readonly string[] {
  return [`${output.id} ${output.state}: ${output.note}`];
}
