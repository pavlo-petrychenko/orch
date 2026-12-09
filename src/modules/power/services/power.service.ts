import { Service } from "@/core/base/service.base.ts";
import { ProjectionsRepository } from "@/modules/journal/index.ts";
import {
  CAFFEINATE,
  CAFFEINATE_FLAGS,
} from "@/modules/power/constants/power.constants.ts";
import type { ActivityProbe, Caffeinate } from "@/modules/power/types/power.typedefs.ts";

/** Keeps the Mac from idle sleep while it matters: an orchestrator has wakes it has not
 * acked, or an agent is active. One `caffeinate` child, started and stopped by
 * `evaluate`, which the daemon loop runs on every tick. */
export class PowerService extends Service {
  readonly name = "power";
  private readonly projections = this.makeRepository(ProjectionsRepository);
  private child: Caffeinate | null = null;
  private probe: ActivityProbe = { isActive: () => false };

  watch(probe: ActivityProbe): this {
    this.probe = probe;
    return this;
  }

  tick(): Promise<void> {
    this.evaluate();
    return Promise.resolve();
  }

  nextDueAt(): number | null {
    return null;
  }

  /** True when the machine is being kept awake after this call. */
  evaluate(): boolean {
    const needed = this.projections.countOpenWakes() > 0 || this.probe.isActive();
    if (needed && this.child === null) this.startCaffeinate();
    if (!needed && this.child !== null) this.stopCaffeinate("nothing waits");
    return this.child !== null;
  }

  shutdown(): void {
    if (this.child !== null) this.stopCaffeinate("daemon stopping");
  }

  private startCaffeinate(): void {
    const { proc, logger } = this.gateways;
    const spawned = proc.spawn(CAFFEINATE, [
      ...CAFFEINATE_FLAGS,
      String(proc.currentPid()),
    ]);
    if (!spawned.ok) {
      logger.warn(`power: could not start caffeinate: ${spawned.error}`);
      return;
    }
    const child = spawned.value;
    this.child = child;
    logger.info(`power: caffeinate started (pid ${child.pid})`);
    void child.exited.then(() => {
      if (this.child === child) this.child = null;
    });
  }

  private stopCaffeinate(reason: string): void {
    const child = this.child;
    this.child = null;
    child?.kill();
    this.gateways.logger.info(`power: caffeinate stopped (${reason})`);
  }
}
