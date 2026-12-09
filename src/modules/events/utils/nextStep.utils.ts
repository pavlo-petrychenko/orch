import type { PersonConfig } from "@/core/schemas/config.schema.ts";
import type { QueueEventKind } from "@/modules/journal/index.ts";

/** What the agent does next, said in the answer to `event_create`, so it neither
 * polls nor forgets the event. */
export function nextStep(kind: QueueEventKind, id: string, person: PersonConfig): string {
  switch (kind) {
    case "fyi":
      return "Shown in Activity; nothing to wait for.";
    case "general":
      return `${person.nameAtStart} reads it when they can; no answer is needed. Carry on.`;
    default:
      return `Keep working on what does not depend on the answer, then call orch_event_wait {"id": "${id}"}. The answer comes back there; if you are not waiting, orch types it to you when you are at rest.`;
  }
}
