import type { Launch } from "@/modules/journal/schemas/domainEvent.schema.ts";

/** What orch keeps for an orchestrator it created (`orch new`) and so can start
 * again: everything a restart needs, and the argv of the last start. */
export type ManagedOrchestrator = {
  readonly home: string;
  readonly workspace: string;
  readonly scope: readonly string[];
  readonly sessionId: string;
  readonly launch: Launch;
  readonly spaceId: string | null;
  readonly argv: readonly string[] | null;
};

/** Why the last start of an orchestrator failed, and how many starts failed in a row. */
export type StartFailure = {
  readonly error: string;
  readonly failures: number;
  readonly at: number;
};

/** An orchestrator as the wakes see it: who to wake, and in which terminal. One
 * registered by hand has no `managed` part: orch did not start it, so it cannot
 * restart it. */
export type Orchestrator = {
  readonly id: string;
  readonly name: string;
  readonly terminalId: string | null;
  readonly managed: ManagedOrchestrator | null;
  /** Orch stops supervising it, and the board drops it. Set for any orchestrator, also
   * one registered by hand. */
  readonly archivedAt: number | null;
  /** Closed for good by the person: archived, its terminal killed, its space closed. */
  readonly closedAt: number | null;
  /** Set by a failed start, cleared by the next start that works. */
  readonly startFailure: StartFailure | null;
  readonly version: number;
  readonly createdAt: number;
  readonly updatedAt: number;
};

/** Created by orch, not archived: orch keeps it running. */
export function isSupervised(orchestrator: Orchestrator): boolean {
  return orchestrator.managed !== null && orchestrator.archivedAt === null;
}
