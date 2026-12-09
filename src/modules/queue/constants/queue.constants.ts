import type { QueueEventKind } from "@/modules/journal/index.ts";

/** What an orchestrator may answer for the person. A merge or deploy go, a permission and a
 * manual action are their own decisions: an orchestrator that could answer them would be
 * approving its own agents' work. */
export const ORCHESTRATOR_ANSWERS: readonly QueueEventKind[] = ["question", "general"];

/** A snooze shorter than this is a mistake, longer than this is a way to lose an event. */
export const MIN_SNOOZE_MS = 60_000;
export const MAX_SNOOZE_MS = 14 * 24 * 3_600_000;
export const SNOOZE_RANGE_TEXT = "1 minute and 14 days";
