import { UseCase } from "@/core/base/useCase.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { err, ok } from "@/core/utils/result.utils.ts";
import {
  AgentRepository,
  GrantRepository,
  isPersonActive,
  ResourceLockRepository,
  type Orchestrator,
  ProjectionsRepository,
} from "@/modules/journal/index.ts";
import type {
  OrchestratorStatus,
  StatusInput,
  StatusOutput,
} from "@/modules/orchestrators/schemas/status.schema.ts";

/** Every orchestrator with its open wakes, live agents (with the grants in force for
 * each) and the locks held or waited for. Called from an orchestrator's own terminal, or
 * an agent's (the MCP tool), it shows only that orchestrator. */
export class StatusUseCase extends UseCase<
  StatusInput,
  Result<StatusOutput, OperationError>
> {
  private readonly projections = this.makeRepository(ProjectionsRepository);
  private readonly agents = this.makeRepository(AgentRepository);
  private readonly grants = this.makeRepository(GrantRepository);
  private readonly locks = this.makeRepository(ResourceLockRepository);

  async execute(input: StatusInput): Promise<Result<StatusOutput, OperationError>> {
    const now = this.gateways.clock.nowMs();
    const chosen = this.chosen(input);
    if (!chosen.ok) return chosen;
    const live = this.agents.live();
    const grants = this.grants.active(now, {});
    const orchestrators = chosen.value.map((orchestrator): OrchestratorStatus => ({
      id: orchestrator.id,
      name: orchestrator.name,
      terminal: orchestrator.terminalId,
      openWakes: this.projections
        .openWakes(orchestrator.id)
        .map((wake) => ({ id: wake.id, reason: wake.reason, body: wake.body })),
      agents: live
        .filter((agent) => agent.orchestratorId === orchestrator.id)
        .map((agent) => ({
          id: agent.id,
          name: agent.name,
          terminal: agent.terminalId,
          state: agent.state,
          since: agent.stateSince,
          deadlineAt: agent.deadlineAt,
          line: agent.line,
          personActive: isPersonActive(agent, now),
          personPrompt: isPersonActive(agent, now) ? agent.personPrompt : null,
          grants: grants
            .filter((grant) => grant.agentId === agent.id)
            .map((grant) => ({
              what: grant.what,
              scope: grant.scope,
              until: grant.until,
            })),
        })),
      locks: this.locks.busy(orchestrator.id).map((lock) => ({
        name: lock.name,
        holder:
          lock.holder === null
            ? null
            : {
                agent: lock.holder.agentName,
                reason: lock.holder.reason,
                expiresAt: lock.holder.expiresAt,
              },
        queue: lock.queue.map((waiter) => ({
          agent: waiter.agentName,
          reason: waiter.reason,
        })),
      })),
    }));
    return ok({ now, orchestrators });
  }

  private chosen(input: StatusInput): Result<readonly Orchestrator[], OperationError> {
    if (input.orchestrator !== undefined) {
      const named = this.projections.orchestratorByName(input.orchestrator);
      return named === null
        ? err({
            code: "not_found",
            message: `no orchestrator named "${input.orchestrator}"`,
          })
        : ok([named]);
    }
    const terminalId = this.ctx.caller.terminalId;
    const own =
      terminalId === null ? null : this.projections.orchestratorByTerminal(terminalId);
    const owner = terminalId === null ? null : this.agents.byTerminal(terminalId);
    const mine =
      own ??
      (owner === null ? null : this.projections.orchestratorById(owner.orchestratorId));
    return ok(mine === null ? this.projections.orchestrators() : [mine]);
  }
}
