import { UseCase } from "@/core/base/useCase.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { err, ok } from "@/core/utils/result.utils.ts";
import type {
  ReassignEventsInput,
  ReassignEventsOutput,
} from "@/modules/agents/schemas/reassignEvents.schema.ts";
import { EventHandoverService } from "@/modules/agents/services/eventHandover.service.ts";
import { type Agent, AgentRepository } from "@/modules/journal/index.ts";

/** `orch admin reassign-events <from> <to>`: the repair for a terminal that was adopted
 * again before adoption moved events by itself. Adoption now does the same. */
export class ReassignEventsUseCase extends UseCase<
  ReassignEventsInput,
  Result<ReassignEventsOutput, OperationError>
> {
  private readonly agents = this.makeRepository(AgentRepository);
  private readonly handover = this.makeService(EventHandoverService);

  async execute(
    input: ReassignEventsInput,
  ): Promise<Result<ReassignEventsOutput, OperationError>> {
    const from = this.one(input.from, "from");
    if (!from.ok) return from;
    const to = this.one(input.to, "to");
    if (!to.ok) return to;
    const moved = this.handover.move(
      from.value,
      to.value,
      `${this.ctx.caller.scope}:reassign-events`,
    );
    if (!moved.ok) return moved;
    return ok({ from: from.value.name, to: to.value.name, moved: moved.value });
  }

  /** An id, or a name that only one agent carries; the newest of a name's gone agents
   * is the one `from` means. */
  private one(ref: string, role: "from" | "to"): Result<Agent, OperationError> {
    const byId = this.agents.byId(ref);
    if (byId !== null) return ok(byId);
    const named = this.agents.all().filter((agent) => agent.name === ref);
    const live = named.filter((agent) => agent.releasedAt === null);
    const pool =
      role === "to" ? live : named.filter((agent) => agent.releasedAt !== null);
    const [first, second] = pool.toSorted(
      (left, right) =>
        (right.releasedAt ?? right.createdAt) - (left.releasedAt ?? left.createdAt),
    );
    if (first === undefined) {
      return err({
        code: "not_found",
        message: `no ${role === "to" ? "live" : "released or closed"} agent "${ref}"`,
      });
    }
    if (second !== undefined && role === "to") {
      return err({
        code: "conflict",
        message: `two live agents are named "${ref}"; give the agent id`,
      });
    }
    return ok(first);
  }
}
