import type { JsonRecord } from "@/core/types/json.typedefs.ts";
import { EventsService } from "@/modules/events/index.ts";
import {
  type EventsHarness,
  PERSON_TERMINAL,
  recordOf,
} from "@/testing/fixtures/events.fixture.ts";

/** A permission event as the PermissionRequest hook raises it, for the agent in
 * `t-agent`. */
export function raisePermission(harness: EventsHarness): string {
  const service = new EventsService({
    ...harness.ctx,
    caller: { scope: "agent", terminalId: "t-agent" },
  });
  const raiser = service.raiser("test");
  if (!raiser.ok) throw new Error(raiser.error.message);
  return service.createByHook(raiser.value, {
    kind: "permission",
    priority: 1,
    title: "Bash: rm -rf build",
    line: "ag-1 wants to run Bash",
    blocks: [{ type: "code", lang: "sh", text: "rm -rf build" }],
    dedupeKey: null,
    permission: {
      toolName: "Bash",
      toolInput: { command: "rm -rf build" },
      suggestions: [],
    },
  }).event.id;
}

/** `orch ui <verb> <args...>` as the person, from a terminal orch does not own: the JSON
 * envelope the UI reads. */
export async function uiCall(
  harness: EventsHarness,
  name: string,
  args: readonly string[],
): Promise<JsonRecord> {
  return recordOf(await harness.call(name, { args: [...args] }, PERSON_TERMINAL));
}
