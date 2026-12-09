import { UseCase } from "@/core/base/useCase.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { err, ok } from "@/core/utils/result.utils.ts";
import type {
  RenameInput,
  RenameOutput,
} from "@/modules/agents/schemas/rename.schema.ts";
import { AgentLookupService } from "@/modules/agents/services/agentLookup.service.ts";
import {
  AgentRepository,
  AppendService,
  ProjectionsRepository,
} from "@/modules/journal/index.ts";

/** Changes the name an agent or an orchestrator is known by. Nothing else about it
 * moves: ids, labels, state and timers stay. A name is unique among an orchestrator's
 * agents and among orchestrators, the same rule adopt and register keep. */
export class RenameUseCase extends UseCase<
  RenameInput,
  Result<RenameOutput, OperationError>
> {
  private readonly lookup = this.makeService(AgentLookupService);
  private readonly agents = this.makeRepository(AgentRepository);
  private readonly projections = this.makeRepository(ProjectionsRepository);
  private readonly appender = this.makeService(AppendService);

  async execute(input: RenameInput): Promise<Result<RenameOutput, OperationError>> {
    return input.orchestrator ? this.renameOrchestrator(input) : this.renameAgent(input);
  }

  private renameAgent(input: RenameInput): Result<RenameOutput, OperationError> {
    const found = this.lookup.find(input.target, undefined);
    if (!found.ok) return found;
    const agent = found.value;
    const taken = this.agents.byName(agent.orchestratorId, input.name);
    if (taken !== null && taken.id !== agent.id) {
      return err({ code: "conflict", message: `an agent named "${input.name}" exists` });
    }
    if (agent.name !== input.name) {
      this.appender.append(
        { type: "AgentRenamed", agentId: agent.id, name: input.name },
        `${this.ctx.caller.scope}:rename`,
      );
    }
    return ok({ kind: "agent", id: agent.id, name: input.name, previous: agent.name });
  }

  private renameOrchestrator(input: RenameInput): Result<RenameOutput, OperationError> {
    const orchestrator =
      this.projections.orchestratorByName(input.target) ??
      this.projections.orchestratorById(input.target);
    if (orchestrator === null) {
      return err({
        code: "not_found",
        message: `no orchestrator named "${input.target}"`,
      });
    }
    const taken = this.projections.orchestratorByName(input.name);
    if (taken !== null && taken.id !== orchestrator.id) {
      return err({
        code: "conflict",
        message: `an orchestrator named "${input.name}" exists`,
      });
    }
    if (orchestrator.name !== input.name) {
      this.appender.append(
        {
          type: "OrchestratorRenamed",
          orchestratorId: orchestrator.id,
          name: input.name,
        },
        `${this.ctx.caller.scope}:rename`,
      );
    }
    return ok({
      kind: "orchestrator",
      id: orchestrator.id,
      name: input.name,
      previous: orchestrator.name,
    });
  }
}
