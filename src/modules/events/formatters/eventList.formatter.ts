import type { ArgsError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { flagValue, hasFlag } from "@/core/utils/args.utils.ts";
import { formatDurationMs } from "@/core/utils/duration.utils.ts";
import type {
  EventListInput,
  EventListOutput,
} from "@/modules/events/schemas/eventList.schema.ts";
import type { EventSummary } from "@/modules/events/schemas/eventView.schema.ts";

const TITLE_WIDTH = 60;

function clip(text: string): string {
  return text.length > TITLE_WIDTH ? `${text.slice(0, TITLE_WIDTH - 1)}…` : text;
}

/** `orch queue`: one line per event, highest priority first (the order the caller
 * sorted them in). */
export function formatEventList(
  events: readonly EventSummary[],
  now: number,
): readonly string[] {
  if (events.length === 0) return ["nothing waits on the user"];
  return events.map((event) => {
    const asks =
      event.asks === 0 ? "" : `  (${event.asks} ask${event.asks === 1 ? "" : "s"})`;
    return `${event.id}  P${event.priority}  ${event.kind}  ${event.state}  ${formatDurationMs(now - event.createdAt)}  ${event.from}  ${clip(event.title)}${asks}`;
  });
}

/** `queue [--orchestrator <name>] [--all]`. */
export function eventListArgs(
  tokens: readonly string[],
): Result<EventListInput, ArgsError> {
  const orchestrator = flagValue(tokens, "--orchestrator");
  const all = hasFlag(tokens, "--all");
  if (orchestrator !== null) {
    return { ok: true, value: all ? { orchestrator, all } : { orchestrator } };
  }
  return { ok: true, value: all ? { all } : {} };
}

export function renderEventList(output: EventListOutput): readonly string[] {
  return formatEventList(output.events, output.now);
}
