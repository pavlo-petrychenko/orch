/** The agent that has the lock, and until when. */
export type LockHolder = {
  readonly agentId: string;
  readonly agentName: string;
  readonly reason: string;
  readonly since: number;
  readonly expiresAt: number;
  readonly ttlMs: number;
};

/** An agent that waits for the lock, in line. `ttlMs` is how long it asked to hold it. */
export type LockWaiter = {
  readonly agentId: string;
  readonly agentName: string;
  readonly reason: string;
  readonly since: number;
  readonly ttlMs: number;
};

/** One named resource of one orchestrator that a single agent at a time may use. The
 * version grows when the holder changes, so the expiry timer of an earlier holder goes
 * stale; the queue changes without a new version. */
export type Lock = {
  readonly orchestratorId: string;
  readonly name: string;
  readonly holder: LockHolder | null;
  readonly queue: readonly LockWaiter[];
  readonly version: number;
  readonly updatedAt: number;
};

export function lockKey(orchestratorId: string, name: string): string {
  return `${orchestratorId}/${name}`;
}

/** Whether the agent holds the lock or stands in its line. */
export function involves(lock: Lock, agentId: string): boolean {
  return (
    lock.holder?.agentId === agentId ||
    lock.queue.some((waiter) => waiter.agentId === agentId)
  );
}
