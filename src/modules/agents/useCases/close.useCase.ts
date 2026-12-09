import { UseCase } from "@/core/base/useCase.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { joinAbs, tryAbsPath } from "@/core/utils/paths.utils.ts";
import { ok } from "@/core/utils/result.utils.ts";
import { ARCHIVE_DIRNAME } from "@/modules/agents/constants/agents.constants.ts";
import type { CloseInput, CloseOutput } from "@/modules/agents/schemas/close.schema.ts";
import { LookupService } from "@/modules/agents/services/lookup.service.ts";
import { OwnershipService } from "@/modules/agents/services/ownership.service.ts";
import { type Agent, AppendService, type Orchestrator } from "@/modules/journal/index.ts";

/** `agent_close`: copies the transcript to `$ORCH_HOME/archive/<orch>/`, marks the
 * agent closed (before its terminal goes, so the exit is not reported as a loss),
 * kills the terminal and closes the space orch opened for it. The worktree stays
 * unless asked, and one with uncommitted changes always stays. */
export class CloseUseCase extends UseCase<
  CloseInput,
  Result<CloseOutput, OperationError>
> {
  private readonly lookup = this.makeService(LookupService);
  private readonly appender = this.makeService(AppendService);
  private readonly ownership = this.makeShared(OwnershipService);

  async execute(input: CloseInput): Promise<Result<CloseOutput, OperationError>> {
    const orchestrator = this.lookup.orchestrator(input.orchestrator);
    if (!orchestrator.ok) return orchestrator;
    const found = this.lookup.liveAgent(orchestrator.value, input.agent);
    if (!found.ok) return found;
    const agent = found.value;
    const notes: string[] = [];
    const archivePath = await this.archive(orchestrator.value, agent, notes);
    this.appender.append(
      { type: "AgentClosed", agentId: agent.id, archivePath },
      `${this.ctx.caller.scope}:close`,
    );
    this.ownership.invalidate();
    await this.endSession(agent, notes);
    const removed = input.remove_worktree
      ? await this.removeWorktree(agent, notes)
      : false;
    return ok({
      agentId: agent.id,
      name: agent.name,
      archivePath,
      worktree: agent.spawn?.worktree ?? null,
      worktreeRemoved: removed,
      notes,
    });
  }

  private async archive(
    orchestrator: Orchestrator,
    agent: Agent,
    notes: string[],
  ): Promise<string | null> {
    const transcript = await this.transcriptOf(agent);
    if (transcript === null) {
      notes.push("no transcript to archive");
      return null;
    }
    const destination = joinAbs(
      this.ctx.paths.home,
      ARCHIVE_DIRNAME,
      orchestrator.name,
      `${agent.name}-${agent.sessionId ?? "unknown"}.jsonl`,
    );
    const copied = await this.gateways.claudeFiles.archiveTranscript(
      transcript,
      destination,
    );
    if (copied.ok) return destination;
    notes.push(`transcript not archived: ${copied.error.message}`);
    return null;
  }

  private async transcriptOf(agent: Agent): Promise<AbsPath | null> {
    const known = tryAbsPath(agent.transcriptPath ?? "");
    if (known !== null) return known;
    const cwd = tryAbsPath(agent.start?.launch.cwd ?? "");
    if (cwd === null || agent.sessionId === null) return null;
    const found = await this.gateways.claudeFiles.sessionTranscript(cwd, agent.sessionId);
    return found.ok ? found.value : null;
  }

  private async endSession(agent: Agent, notes: string[]): Promise<void> {
    const { herdrApp, herdrCore } = this.gateways;
    if (agent.terminalId !== "") {
      const killed = await herdrCore.terminalKill(agent.terminalId);
      if (!killed.ok && killed.error.kind !== "not_found") {
        notes.push(`terminal ${agent.terminalId} not killed: ${killed.error.message}`);
      }
    }
    const spaceId = agent.start?.spaceId ?? null;
    if (spaceId === null) return;
    const closed = await herdrApp.spaceClose(spaceId);
    if (!closed.ok) notes.push(`space ${spaceId} not closed: ${closed.error.message}`);
  }

  private async removeWorktree(agent: Agent, notes: string[]): Promise<boolean> {
    const repo = tryAbsPath(agent.spawn?.repo ?? "");
    const worktree = tryAbsPath(agent.spawn?.worktree ?? "");
    if (repo === null || worktree === null) {
      notes.push("worktree kept: orch did not make it");
      return false;
    }
    const dirty = await this.gateways.git.isDirty(worktree);
    if (!dirty.ok || dirty.value) {
      notes.push(
        dirty.ok
          ? `worktree kept: ${worktree} has uncommitted changes`
          : `worktree kept: ${dirty.error.message}`,
      );
      return false;
    }
    const removed = await this.gateways.git.worktreeRemove(repo, worktree);
    if (!removed.ok) notes.push(`worktree kept: ${removed.error.message}`);
    return removed.ok;
  }
}
