import { UseCase } from "@/core/base/useCase.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { tryAbsPath } from "@/core/utils/paths.utils.ts";
import { err, ok } from "@/core/utils/result.utils.ts";
import type {
  ResumeInput,
  ResumeOutput,
} from "@/modules/agents/schemas/resume.schema.ts";
import { AgentStarterService } from "@/modules/agents/services/agentStarter.service.ts";
import { LookupService } from "@/modules/agents/services/lookup.service.ts";

/** `agent_resume`: a lost spawned agent gets its session back in a new space in its
 * worktree, `--resume` with every flag it had; it is `working` again at its
 * SessionStart. */
export class ResumeUseCase extends UseCase<
  ResumeInput,
  Result<ResumeOutput, OperationError>
> {
  private readonly lookup = this.makeService(LookupService);
  private readonly starter = this.makeShared(AgentStarterService);

  async execute(input: ResumeInput): Promise<Result<ResumeOutput, OperationError>> {
    const orchestrator = this.lookup.orchestrator(input.orchestrator);
    if (!orchestrator.ok) return orchestrator;
    const found = this.lookup.liveAgent(orchestrator.value, input.agent);
    if (!found.ok) return found;
    const agent = found.value;
    if (agent.state !== "lost") {
      return err({
        code: "conflict",
        message: `agent ${agent.name} is ${agent.state}; only a lost agent is resumed`,
      });
    }
    const worktree = tryAbsPath(agent.spawn?.worktree ?? "");
    if (worktree === null || !(await this.gateways.fs.exists(worktree))) {
      return err({
        code: "not_found",
        message: `agent ${agent.name} has no worktree to resume in`,
      });
    }
    const started = await this.starter.start(agent);
    if (!started.ok) return err({ code: "unavailable", message: started.error });
    return ok({
      agentId: agent.id,
      name: agent.name,
      state: started.value.state,
      terminal: started.value.terminalId,
    });
  }
}
