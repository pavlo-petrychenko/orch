import { Service } from "@/core/base/service.base.ts";
import {
  isSupervised,
  type Orchestrator,
  ProjectionsRepository,
} from "@/modules/journal/index.ts";
import { OrchestratorStarterService } from "@/modules/orchestrators/services/orchestratorStarter.service.ts";
import { restartDelayMs } from "@/modules/orchestrators/utils/restartDelay.utils.ts";

/** Keeps every orchestrator orch created running. The terminal watch clears the
 * terminal of one whose terminal is gone (its exit event at once, or the 30 s
 * reconcile, which also covers a reboot); on its next tick this starts it again with
 * `--resume`. A failed start is tried again after a pause that doubles from 30 s to
 * 5 min, and meanwhile the board shows the orchestrator as `failed` with the error.
 * Archived ones are left. */
export class SupervisorService extends Service {
  readonly name = "orchestrators";
  private readonly projections = this.makeRepository(ProjectionsRepository);
  private readonly starter = this.makeShared(OrchestratorStarterService);
  private readonly retryAt = new Map<string, number>();

  nextDueAt(): number | null {
    const waiting = [...this.retryAt.values()];
    return waiting.length === 0 ? null : Math.min(...waiting);
  }

  async tick(): Promise<void> {
    const due = this.projections
      .orchestrators()
      .filter((orchestrator) => isSupervised(orchestrator))
      .filter((orchestrator) => orchestrator.terminalId === null)
      .filter((orchestrator) => !this.starter.isStarting(orchestrator.id))
      .filter((orchestrator) => this.isDue(orchestrator));
    await due.reduce(
      (previous, orchestrator) => previous.then(() => this.restart(orchestrator)),
      Promise.resolve(),
    );
  }

  private isDue(orchestrator: Orchestrator): boolean {
    return (this.retryAt.get(orchestrator.id) ?? 0) <= this.gateways.clock.nowMs();
  }

  private async restart(orchestrator: Orchestrator): Promise<void> {
    const { logger, clock } = this.gateways;
    logger.warn(`orchestrator ${orchestrator.name} has no terminal; starting it again`);
    const started = await this.starter.start(orchestrator);
    if (started.ok) {
      this.retryAt.delete(orchestrator.id);
      logger.info(
        `orchestrator ${orchestrator.name} is back in ${started.value.terminalId ?? "?"}`,
      );
      return;
    }
    const failures =
      this.projections.orchestratorById(orchestrator.id)?.startFailure?.failures ?? 1;
    this.retryAt.set(orchestrator.id, clock.nowMs() + restartDelayMs(failures));
    logger.error(`orchestrator ${orchestrator.name} did not start: ${started.error}`);
  }
}
