import { Service } from "@/core/base/service.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { LOCK_ATTEMPTS } from "@/modules/daemon/constants/migrations.constants.ts";

/** One daemon per orch home. The lock file holds the holder's pid and is created with
 * an exclusive write, so two daemons starting together cannot both win. A file whose
 * holder is gone is stale and is taken over. */
export class LockService extends Service {
  async acquire(
    lockPath: AbsPath,
    attemptsLeft: number = LOCK_ATTEMPTS,
  ): Promise<Result<void, OperationError>> {
    const { fs, proc, logger } = this.gateways;
    if (attemptsLeft === 0) {
      return {
        ok: false,
        error: { code: "conflict", message: `could not take the lock ${lockPath}` },
      };
    }
    if (await fs.writeExclusive(lockPath, `${proc.currentPid()}\n`)) {
      return { ok: true, value: undefined };
    }
    const holder = await this.readHolder(lockPath);
    if (holder !== null && proc.isAlive(holder)) {
      return {
        ok: false,
        error: {
          code: "conflict",
          message: `orchd is already running (pid ${holder}, lock ${lockPath})`,
        },
      };
    }
    logger.warn(`removing stale lock ${lockPath} (holder ${holder ?? "unknown"})`);
    await fs.remove(lockPath);
    return this.acquire(lockPath, attemptsLeft - 1);
  }

  /** Removes the lock only if this process still owns it. */
  async release(lockPath: AbsPath): Promise<void> {
    const holder = await this.readHolder(lockPath);
    if (holder === this.gateways.proc.currentPid())
      await this.gateways.fs.remove(lockPath);
  }

  private async readHolder(lockPath: AbsPath): Promise<number | null> {
    try {
      const pid = Number.parseInt(await this.gateways.fs.readFile(lockPath), 10);
      return Number.isInteger(pid) && pid > 0 ? pid : null;
    } catch {
      return null;
    }
  }
}
