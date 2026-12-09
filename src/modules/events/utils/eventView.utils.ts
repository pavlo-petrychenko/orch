import { BlocksSchema, type Block } from "@/modules/events/schemas/blocks.schema.ts";
import type {
  EventSummary,
  EventView,
} from "@/modules/events/schemas/eventView.schema.ts";
import type { QueueEvent } from "@/modules/journal/index.ts";

/** Who raised an event, as one label: `main / lane`, or `main` for the orchestrator. */
export type EventSource = {
  readonly orchestrator: string;
  readonly agent: string | null;
};

export function sourceLabel(source: EventSource): string {
  return source.agent === null
    ? source.orchestrator
    : `${source.orchestrator} / ${source.agent}`;
}

/** The blocks an event holds, parsed. Blocks were checked when it was raised; one that
 * no longer parses (a block type that changed since) reads as no blocks. */
export function blocksOf(event: Pick<QueueEvent, "blocks">): readonly Block[] {
  const parsed = BlocksSchema.safeParse(event.blocks);
  return parsed.success ? parsed.data : [];
}

/** What an event says about itself in a few words: the first text block, else its line. */
export function contextOf(event: Pick<QueueEvent, "blocks" | "line">): string {
  for (const block of blocksOf(event)) {
    if (block.type === "text") return block.text;
  }
  return event.line;
}

export function toView(event: QueueEvent, source: EventSource): EventView {
  return {
    id: event.id,
    kind: event.kind,
    priority: event.priority,
    state: event.state,
    title: event.title,
    line: event.line,
    blocks: event.blocks.map((block) => block),
    orchestrator: source.orchestrator,
    agent: source.agent,
    createdAt: event.createdAt,
    updatedAt: event.updatedAt,
    touchedAt: event.touchedAt,
    pings: event.pings,
    snoozedUntil: event.snoozedUntil,
    staleRemoveAt: event.staleRemoveAt,
    permission:
      event.permission === null
        ? null
        : { toolName: event.permission.toolName, toolInput: event.permission.toolInput },
    answer: event.answer,
    resolution: event.resolution,
    asks: event.asks.map((ask) => ask),
    plan: event.plan,
  };
}

export function toSummary(event: QueueEvent, source: EventSource): EventSummary {
  return {
    id: event.id,
    kind: event.kind,
    priority: event.priority,
    state: event.state,
    title: event.title,
    from: sourceLabel(source),
    createdAt: event.createdAt,
    asks: event.asks.length,
    plan: event.plan,
  };
}
