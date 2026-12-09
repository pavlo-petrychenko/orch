import { UseCase } from "@/core/base/useCase.base.ts";
import { ORCH_VERSION } from "@/core/constants/version.constants.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import type {
  RunDaemonInput,
  RunDaemonOutput,
} from "@/modules/daemon/schemas/runDaemon.schema.ts";
import { LifecycleService } from "@/modules/daemon/services/lifecycle.service.ts";

/** Runs the daemon in the foreground: start, announce, wait for SIGINT or SIGTERM,
 * stop. A start that fails (another daemon holds the lock, the socket cannot open)
 * is returned as an error and nothing keeps running. */
export class RunDaemonUseCase extends UseCase<
  RunDaemonInput,
  Result<RunDaemonOutput, OperationError>
> {
  private readonly lifecycle = this.makeService(LifecycleService);

  async execute(
    _input: RunDaemonInput,
  ): Promise<Result<RunDaemonOutput, OperationError>> {
    const { proc, stdio, logger } = this.gateways;
    // Listen for the signal before anything else, so a SIGTERM that arrives while the
    // daemon boots still ends in a clean stop instead of a stale lock and socket.
    const terminated = proc.onTerminate();
    const started = await this.lifecycle.start();
    if (!started.ok) return started;

    const pid = proc.currentPid();
    const socketPath = this.ctx.paths.socket;
    stdio.write(`orchd ${ORCH_VERSION} listening on ${socketPath} (pid ${pid})`);
    logger.info(`orchd ${ORCH_VERSION} listening on ${socketPath}`);

    const stoppedBy = await terminated;
    logger.info(`orchd stopping on ${stoppedBy}`);
    await this.lifecycle.stop();
    return { ok: true, value: { pid, socketPath, stoppedBy } };
  }
}
