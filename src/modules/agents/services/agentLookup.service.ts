import { Service } from "@/core/base/service.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { err, ok } from "@/core/utils/result.utils.ts";
import {
  type Agent,
  AgentRepository,
  ProjectionsRepository,
} from "@/modules/journal/index.ts";

/** Finds the live agent a person means by an id or a name. A name two orchestrators
 * share needs `orchestratorName` to pick one; an id never does. */
export class AgentLookupService extends Service {
  private readonly agents = this.makeRepository(AgentRepository);
  private readonly projections = this.makeRepository(ProjectionsRepository);

  find(ref: string, orchestratorName: string | undefined): Result<Agent, OperationError> {
    const byId = this.agents.byId(ref);
    if (byId !== null && byId.releasedAt === null) return ok(byId);
    const orchestratorId =
      orchestratorName === undefined
        ? null
        : (this.projections.orchestratorByName(orchestratorName)?.id ?? "");
    const named = this.agents
      .live()
      .filter((agent) => agent.name === ref)
      .filter(
        (agent) => orchestratorId === null || agent.orchestratorId === orchestratorId,
      );
    const [only, second] = named;
    if (only === undefined) {
      return err({ code: "not_found", message: this.missing(ref, orchestratorId) });
    }
    if (second !== undefined) {
      return err({
        code: "conflict",
        message: `two agents are named "${ref}"; give the agent id, or the orchestrator`,
      });
    }
    return ok(only);
  }

  /** A name that only released or closed agents carry is "gone", not "unknown". */
  private missing(ref: string, orchestratorId: string | null): string {
    const gone = this.agents
      .all()
      .filter(
        (agent) =>
          (agent.id === ref || agent.name === ref) &&
          (orchestratorId === null || agent.orchestratorId === orchestratorId),
      )
      .toSorted((left, right) => (right.releasedAt ?? 0) - (left.releasedAt ?? 0))[0];
    return gone === undefined
      ? `no live agent "${ref}"`
      : `no live agent "${ref}": not found (${gone.state})`;
  }
}
