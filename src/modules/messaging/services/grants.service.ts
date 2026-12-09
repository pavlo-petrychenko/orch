import { Service } from "@/core/base/service.base.ts";
import {
  GrantRepository,
  type Grant,
  ProjectionsRepository,
} from "@/modules/journal/index.ts";
import type { GrantView } from "@/modules/messaging/schemas/grant.schema.ts";

/** Which grants to list: one agent's, or one orchestrator's, or (empty) everyone's. */
export type GrantScope = {
  readonly orchestratorId?: string;
  readonly agentId?: string;
};

/** What the journal remembers about grants, as the views the tools return. */
export class GrantsService extends Service {
  private readonly grants = this.makeRepository(GrantRepository);
  private readonly projections = this.makeRepository(ProjectionsRepository);

  /** Grants in force now, for one orchestrator or one agent or everyone. */
  inForce(filter: GrantScope): readonly GrantView[] {
    const now = this.gateways.clock.nowMs();
    return this.grants.active(now, filter).map((grant) => this.view(grant));
  }

  view(grant: Grant): GrantView {
    return {
      id: grant.id,
      agent: grant.agentName,
      agentId: grant.agentId,
      orchestrator:
        this.projections.orchestratorById(grant.orchestratorId)?.name ??
        grant.orchestratorId,
      what: grant.what,
      scope: grant.scope,
      until: grant.until,
      at: grant.createdAt,
    };
  }
}
