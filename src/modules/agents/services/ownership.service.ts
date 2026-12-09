import { Service } from "@/core/base/service.base.ts";
import type { Owner } from "@/modules/agents/types/agents.typedefs.ts";
import { AgentRepository, ProjectionsRepository } from "@/modules/journal/index.ts";

/** Who owns a terminal, answered from memory: every hook of every Claude session on
 * the machine asks, and almost all of them are owned by nobody. The map is rebuilt
 * from the projections after anything that changes ownership calls `invalidate`. One
 * instance per daemon (`makeShared`). */
export class OwnershipService extends Service {
  private readonly projections = this.makeRepository(ProjectionsRepository);
  private readonly agents = this.makeRepository(AgentRepository);
  private owners: ReadonlyMap<string, Owner> | null = null;

  ownerOf(terminalId: string): Owner | null {
    this.owners ??= this.load();
    return this.owners.get(terminalId) ?? null;
  }

  invalidate(): void {
    this.owners = null;
  }

  private load(): ReadonlyMap<string, Owner> {
    const owners = new Map<string, Owner>();
    for (const orchestrator of this.projections.orchestrators()) {
      if (orchestrator.terminalId === null) continue;
      owners.set(orchestrator.terminalId, {
        role: "orchestrator",
        orchestratorId: orchestrator.id,
      });
    }
    for (const agent of this.agents.live()) {
      owners.set(agent.terminalId, {
        role: "agent",
        agentId: agent.id,
        orchestratorId: agent.orchestratorId,
      });
    }
    return owners;
  }
}
