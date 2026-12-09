import { UseCase } from "@/core/base/useCase.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { err, ok } from "@/core/utils/result.utils.ts";
import { LABEL_ORCHESTRATOR } from "@/modules/agents/constants/agents.constants.ts";
import { newId, OwnershipService } from "@/modules/agents/index.ts";
import { AppendService, ProjectionsRepository } from "@/modules/journal/index.ts";
import type {
  RegisterInput,
  RegisterOutput,
} from "@/modules/orchestrators/schemas/register.schema.ts";

/** Makes the Claude session in a terminal an orchestrator: orch wakes it, gates it and
 * supervises the agents adopted for it. Registering the same name again moves it to
 * the new terminal and keeps its id (a restarted session). */
export class RegisterUseCase extends UseCase<
  RegisterInput,
  Result<RegisterOutput, OperationError>
> {
  private readonly projections = this.makeRepository(ProjectionsRepository);
  private readonly appender = this.makeService(AppendService);
  private readonly ownership = this.makeShared(OwnershipService);

  async execute(input: RegisterInput): Promise<Result<RegisterOutput, OperationError>> {
    const terminal = input.terminal ?? this.ctx.caller.terminalId;
    if (terminal === null) {
      return err({
        code: "invalid_input",
        message: "run orch register inside a Herdr terminal, or give --terminal",
      });
    }
    const owner = this.ownership.ownerOf(terminal);
    const holder = this.projections.orchestratorByTerminal(terminal);
    const name = input.name ?? holder?.name ?? `orch-${terminal}`;
    if (owner?.role === "agent") {
      return err({ code: "conflict", message: `terminal ${terminal} is an agent's` });
    }
    if (holder !== null && holder.name !== name) {
      return err({
        code: "conflict",
        message: `terminal ${terminal} is orchestrator ${holder.name} already`,
      });
    }
    const existing = this.projections.orchestratorByName(name);
    const id =
      existing?.id ??
      newId(
        "or",
        this.gateways.clock.nowMs(),
        (candidate) => this.projections.orchestratorById(candidate) !== null,
      );
    const labelled = await this.gateways.herdrCore.terminalLabel(terminal, {
      [LABEL_ORCHESTRATOR]: id,
    });
    if (!labelled.ok) {
      const code = labelled.error.kind === "not_found" ? "not_found" : "unavailable";
      return err({ code, message: labelled.error.message });
    }
    this.appender.append(
      { type: "OrchestratorRegistered", orchestratorId: id, name, terminalId: terminal },
      `${this.ctx.caller.scope}:register`,
    );
    this.ownership.invalidate();
    return ok({ orchestratorId: id, name, terminal, again: existing !== null });
  }
}
