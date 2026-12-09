/** One reason to wake an orchestrator. Open until acked; `deliveredAt` is the first
 * time a batch carried it, `sends` how many batches did. */
export type Wake = {
  readonly id: string;
  readonly orchestratorId: string;
  readonly reason: string;
  readonly entity: string;
  readonly entityVersion: number;
  readonly body: string;
  readonly createdAt: number;
  readonly deliveredAt: number | null;
  readonly ackedAt: number | null;
  readonly sends: number;
  readonly version: number;
};

export function isOpen(wake: Wake): boolean {
  return wake.ackedAt === null;
}

export function byAge(left: Wake, right: Wake): number {
  return left.createdAt - right.createdAt || left.id.localeCompare(right.id);
}
