import { Service } from "@/core/base/service.base.ts";
import { isWithin } from "@/core/utils/paths.utils.ts";
import {
  MS_PER_SECOND,
  TRUST_POLL_MS,
  TRUST_SETTLED_STATUSES,
} from "@/modules/agents/constants/agents.constants.ts";

/** Answers Claude Code's trust dialogs on a session orch just started: one for its
 * cwd, one for each `--add-dir` not trusted yet. They show before any hook runs, so the
 * screen is the only place to see them. A dialog is answered only for a folder orch
 * started the session with that is inside one of the roots (the workspace, orch's own
 * home); any other is left for a person, and the spawn timeout reports the agent. One
 * instance per daemon (`makeShared`), so the watches outlive the call that started
 * them. */
export class TrustWatchService extends Service {
  private readonly watches = new Set<Promise<void>>();
  private readonly controller = new AbortController();

  watch(terminalId: string, folders: readonly string[], roots: readonly string[]): void {
    const deadline =
      this.gateways.clock.nowMs() + this.config.orchestrators.trustWaitS * MS_PER_SECOND;
    const running: Promise<void> = this.guarded(
      terminalId,
      folders,
      roots,
      deadline,
    ).finally(() => this.watches.delete(running));
    this.watches.add(running);
  }

  /** Resolves when every watch running now has ended. */
  async settled(): Promise<void> {
    await Promise.all(this.watches);
  }

  stop(): void {
    this.controller.abort();
  }

  private async guarded(
    terminalId: string,
    folders: readonly string[],
    roots: readonly string[],
    deadline: number,
  ): Promise<void> {
    try {
      await this.poll(terminalId, folders, roots, deadline);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.gateways.logger.error(`trust watch on ${terminalId} failed: ${reason}`);
    }
  }

  private async poll(
    terminalId: string,
    folders: readonly string[],
    roots: readonly string[],
    deadline: number,
  ): Promise<void> {
    const { clock, herdrCore } = this.gateways;
    if (this.controller.signal.aborted || clock.nowMs() >= deadline) return;
    const terminal = await herdrCore.terminalGet(terminalId);
    if (!terminal.ok && terminal.error.kind === "not_found") return;
    if (terminal.ok && !terminal.value.live) return;
    if (terminal.ok && TRUST_SETTLED_STATUSES.includes(terminal.value.status)) return;
    const shown = await herdrCore.trustPrompt(terminalId);
    if (shown.ok && shown.value !== null) {
      const outcome = await this.answer(terminalId, shown.value.folder, folders, roots);
      if (outcome === "refused") return;
    }
    await clock.sleepMs(TRUST_POLL_MS, this.controller.signal);
    await this.poll(terminalId, folders, roots, deadline);
  }

  /** `later` when the dialog did not take the answer yet; another may follow either way. */
  private async answer(
    terminalId: string,
    folder: string,
    folders: readonly string[],
    roots: readonly string[],
  ): Promise<"answered" | "later" | "refused"> {
    const { herdrCore, logger } = this.gateways;
    const allowed =
      folders.includes(folder) && roots.some((root) => isWithin(folder, root));
    if (!allowed) {
      logger.warn(
        `trust dialog in ${terminalId} for ${folder} left for a person: orch answers it only for ${folders.join(", ")} inside ${roots.join(", ")}`,
      );
      return "refused";
    }
    const accepted = await herdrCore.acceptTrust(terminalId, folder);
    if (!accepted.ok || !accepted.value) return "later";
    logger.info(`trusted ${folder} in ${terminalId}`);
    return "answered";
  }
}
