import { UseCase } from "@/core/base/useCase.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { err, ok } from "@/core/utils/result.utils.ts";
import { LookupService, parseWhen } from "@/modules/agents/index.ts";
import { EventsService } from "@/modules/events/index.ts";
import { AppendService } from "@/modules/journal/index.ts";
import type {
  GrantRecordInput,
  GrantRecordOutput,
} from "@/modules/messaging/schemas/grant.schema.ts";
import { GrantsService } from "@/modules/messaging/services/grants.service.ts";

/** The orchestrator records what one of its agents may do. It is a record: orch checks
 * nothing against it, the agent and the person read it. */
export class GrantRecordUseCase extends UseCase<
  GrantRecordInput,
  Result<GrantRecordOutput, OperationError>
> {
  private readonly appender = this.makeService(AppendService);
  private readonly events = this.makeService(EventsService);
  private readonly lookup = this.makeService(LookupService);
  private readonly grants = this.makeService(GrantsService);

  async execute(
    input: GrantRecordInput,
  ): Promise<Result<GrantRecordOutput, OperationError>> {
    if (this.events.caller().role !== "orchestrator") {
      return err({
        code: "forbidden",
        message:
          "orch_grant_record is for orchestrators: only they say what an agent may do",
      });
    }
    const orchestrator = this.lookup.orchestrator(undefined);
    if (!orchestrator.ok) return orchestrator;
    const agent = this.lookup.liveAgent(orchestrator.value, input.agent);
    if (!agent.ok) return agent;
    const now = this.gateways.clock.nowMs();
    let until: number | null = null;
    if (input.until !== undefined) {
      const parsed = parseWhen(input.until, now);
      if (!parsed.ok) return err({ code: "invalid_input", message: parsed.error });
      if (parsed.value <= now) {
        return err({ code: "invalid_input", message: "until must be in the future" });
      }
      until = parsed.value;
    }
    const appended = this.appender.append(
      {
        type: "GrantRecorded",
        orchestratorId: orchestrator.value.id,
        agentId: agent.value.id,
        agentName: agent.value.name,
        what: input.what,
        scope: input.scope ?? null,
        until,
      },
      "grant:record",
    );
    const grant = appended.state.grants.get(`gr-${appended.seq}`);
    if (grant === undefined) {
      return err({ code: "internal", message: "the grant was not recorded" });
    }
    return ok({ grant: this.grants.view(grant) });
  }
}
