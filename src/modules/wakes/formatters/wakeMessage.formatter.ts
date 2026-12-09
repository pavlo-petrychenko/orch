import type { Wake } from "@/modules/journal/index.ts";
import { ACK_TOOL, MAX_BODY_CHARS } from "@/modules/wakes/constants/wakes.constants.ts";

function oneLine(text: string): string {
  // The list adds its own punctuation, so a body's closing period would double it.
  const flat = text
    .replaceAll(/\s+/g, " ")
    .trim()
    .replace(/[.;]+$/, "");
  return flat.length > MAX_BODY_CHARS ? `${flat.slice(0, MAX_BODY_CHARS - 1)}…` : flat;
}

/** The text typed into an orchestrator's terminal: one line, because Herdr submits
 * what it pastes, and the ack call spelled out so the model can copy it. */
export function formatWakeMessage(orchestrator: string, wakes: readonly Wake[]): string {
  const count = wakes.length === 1 ? "1 wake" : `${wakes.length} wakes`;
  const items = wakes.map((wake) => `[${wake.id} ${wake.reason}] ${oneLine(wake.body)}`);
  const ids = JSON.stringify({ ids: wakes.map((wake) => wake.id) });
  return `orch: ${count} for ${orchestrator} - ${items.join("; ")}. When handled, call ${ACK_TOOL} ${ids}`;
}
