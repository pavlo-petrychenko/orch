/** The ack chain of one orchestrator. Idle while `startedAt` is null; otherwise it
 * started at the first delivery nobody acked, and `step` counts the steps taken. */
export type WakeChain = {
  readonly orchestratorId: string;
  readonly startedAt: number | null;
  readonly step: number;
  readonly pings: number;
  readonly version: number;
};

export function idleChain(orchestratorId: string): WakeChain {
  return { orchestratorId, startedAt: null, step: 0, pings: 0, version: 0 };
}
