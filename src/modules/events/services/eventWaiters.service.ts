import { Service } from "@/core/base/service.base.ts";

/** Who is blocked in `event_wait` (or in the permission hook) on which event, so a
 * change to the event ends the wait at once instead of at the next poll. One instance
 * per daemon (`makeShared`): the writer and the waiter are different calls. */
export class EventWaitersService extends Service {
  private readonly waiting = new Map<string, Set<AbortController>>();

  /** Sleeps up to `ms`, or until `wake` is called for this event. */
  async sleep(eventId: string, ms: number): Promise<void> {
    const controller = new AbortController();
    const group = this.waiting.get(eventId) ?? new Set<AbortController>();
    group.add(controller);
    this.waiting.set(eventId, group);
    try {
      await this.gateways.clock.sleepMs(ms, controller.signal);
    } finally {
      group.delete(controller);
      if (group.size === 0) this.waiting.delete(eventId);
    }
  }

  wake(eventId: string): void {
    for (const controller of this.waiting.get(eventId) ?? []) controller.abort();
  }

  isWaiting(eventId: string): boolean {
    return this.waiting.has(eventId);
  }
}
