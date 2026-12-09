import { Service } from "@/core/base/service.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { err, ok } from "@/core/utils/result.utils.ts";
import {
  type Agent,
  AgentRepository,
  isFinal,
  type Orchestrator,
  ProjectionsRepository,
} from "@/modules/journal/index.ts";

/** Who a lifecycle call acts for. An orchestrator's MCP call speaks for the terminal
 * it runs in; a person names the orchestrator. Agents are found by name within it. */
export class LookupService extends Service {
  private readonly projections = this.makeRepository(ProjectionsRepository);
  private readonly agents = this.makeRepository(AgentRepository);

  orchestrator(named: string | undefined): Result<Orchestrator, OperationError> {
    const terminalId = this.ctx.caller.terminalId;
    const own =
      terminalId === null ? null : this.projections.orchestratorByTerminal(terminalId);
    if (own !== null) {
      if (named === undefined || named === own.name) return ok(own);
      return err({
        code: "forbidden",
        message: `orchestrator ${own.name} acts only for itself, not for ${named}`,
      });
    }
    if (named === undefined) {
      return err({
        code: "invalid_input",
        message: "call this from an orchestrator's terminal, or name the orchestrator",
      });
    }
    const byName = this.projections.orchestratorByName(named);
    if (byName !== null) return ok(byName);
    return err({ code: "not_found", message: `no orchestrator named "${named}"` });
  }

  /** A live (not released, not closed) agent of the orchestrator, by name or id. */
  liveAgent(orchestrator: Orchestrator, agent: string): Result<Agent, OperationError> {
    const found =
      this.agents.byName(orchestrator.id, agent) ??
      [this.agents.byId(agent)].find(
        (byId) => byId?.orchestratorId === orchestrator.id,
      ) ??
      null;
    if (found === null) {
      const gone = this.agents.finalByName(orchestrator.id, agent);
      return err({
        code: "not_found",
        message:
          gone === null
            ? `orchestrator ${orchestrator.name} has no agent "${agent}"`
            : `orchestrator ${orchestrator.name} has no live agent "${agent}": not found (${gone.state})`,
      });
    }
    if (isFinal(found.state)) {
      return err({ code: "conflict", message: `agent ${found.name} is ${found.state}` });
    }
    return ok(found);
  }
}
