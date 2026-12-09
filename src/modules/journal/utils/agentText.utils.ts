import { ADOPTION_LINES } from "@/modules/journal/constants/journal.constants.ts";
import type { Agent } from "@/modules/journal/entities/agent.entity.ts";

/** `2026-12-07T15:04Z`: minutes are enough for a deadline a person reads. */
export function shortTime(ms: number): string {
  return `${new Date(ms).toISOString().slice(0, 16)}Z`;
}

export function withNote(text: string, note: string): string {
  const trimmed = note.trim();
  return trimmed === "" ? text : `${text}: ${trimmed}`;
}

/** What an agent adopted into `state` says about itself, or null for a state it is
 * never adopted into. */
export function adoptionLine(state: string): string | null {
  return Object.entries(ADOPTION_LINES).find(([key]) => key === state)?.[1] ?? null;
}

/** What an agent-owned state (`background`, `waiting_external`) says when its deadline
 * passes without the agent coming back. */
export function overdueLine(agent: Agent): string {
  if (agent.state === "waiting_external" && agent.expectation !== null) {
    const { what, by } = agent.expectation;
    return `"${what}" expected by ${shortTime(by)} did not arrive`;
  }
  return `background time is up (${agent.line})`;
}

/** The body of the wake an agent's state raises: the orchestrator owns every state that
 * wakes, so the line is what happened. */
export function agentWakeText(agent: Agent): string {
  if (agent.line === adoptionLine(agent.state)) return `${agent.name} is ${agent.line}`;
  return `agent ${agent.name}: ${agent.line}`;
}
