/** What an orchestrator lets one agent do: a record for the agent and for the person to read,
 * nothing enforces it. `scope` narrows `what` (a repo, an environment); `until` is when
 * it lapses, null for no end. */
export type Grant = {
  readonly id: string;
  readonly orchestratorId: string;
  readonly agentId: string;
  readonly agentName: string;
  readonly what: string;
  readonly scope: string | null;
  readonly until: number | null;
  readonly createdAt: number;
};

export function isGrantActive(grant: Grant, now: number): boolean {
  return grant.until === null || grant.until > now;
}
