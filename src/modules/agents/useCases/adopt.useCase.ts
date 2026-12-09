import { UseCase } from "@/core/base/useCase.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { err, ok } from "@/core/utils/result.utils.ts";
import type { HerdrTerminal } from "@/gateways/herdrCore/herdrCore.typedefs.ts";
import {
  LABEL_AGENT,
  LABEL_OWNER,
  LABEL_SPACE,
} from "@/modules/agents/constants/agents.constants.ts";
import type { AdoptInput, AdoptOutput } from "@/modules/agents/schemas/adopt.schema.ts";
import { EventHandoverService } from "@/modules/agents/services/eventHandover.service.ts";
import { OwnershipService } from "@/modules/agents/services/ownership.service.ts";
import { newId } from "@/modules/agents/utils/ids.utils.ts";
import {
  type AdoptStart,
  AgentRepository,
  agentWakeText,
  AppendService,
  entityKey,
  ProjectionsRepository,
} from "@/modules/journal/index.ts";
import { WakesService } from "@/modules/wakes/index.ts";

/** Where an adopted session starts, read from Herdr's word for it: Claude Code says
 * `done` after every turn and `idle` before the first, so both are at rest, and no
 * hook will announce a session that never runs again; a permission prompt likewise.
 * Anything else is taken to be working, and its hooks will say otherwise. */
function startOf(terminal: HerdrTerminal): AdoptStart {
  if (terminal.status === "done" || terminal.status === "idle") return "turn_ended";
  if (terminal.status === "blocked" && terminal.statusKind === "permission") {
    return "waiting_permission";
  }
  return "working";
}

function startedAt(terminal: HerdrTerminal): number {
  return terminal.createdMs ?? Number.MAX_SAFE_INTEGER;
}

/** Puts a running Claude session under an orchestrator: the terminal gets the
 * `orch.owner` and `orch.agent` labels, and the agent starts in `working`, or at rest
 * or on a permission prompt when Herdr says the session already is (and the
 * orchestrator is woken for it at once). The hooks are global, so nothing restarts. A
 * terminal someone already owns is refused. The live events of an agent that was
 * released from this terminal move to the new agent. */
export class AdoptUseCase extends UseCase<
  AdoptInput,
  Result<AdoptOutput, OperationError>
> {
  private readonly projections = this.makeRepository(ProjectionsRepository);
  private readonly agents = this.makeRepository(AgentRepository);
  private readonly appender = this.makeService(AppendService);
  private readonly wakes = this.makeService(WakesService);
  private readonly ownership = this.makeShared(OwnershipService);
  private readonly handover = this.makeService(EventHandoverService);

  async execute(input: AdoptInput): Promise<Result<AdoptOutput, OperationError>> {
    const orchestrator = this.projections.orchestratorByName(input.orchestrator);
    if (orchestrator === null) {
      return err({
        code: "not_found",
        message: `no orchestrator named "${input.orchestrator}"`,
      });
    }
    const owner = this.ownership.ownerOf(input.terminal);
    if (owner !== null) {
      return err({
        code: "conflict",
        message: `terminal ${input.terminal} already belongs to an ${owner.role}`,
      });
    }
    const terminal = await this.gateways.herdrCore.terminalGet(input.terminal);
    if (!terminal.ok) {
      const code = terminal.error.kind === "not_found" ? "not_found" : "unavailable";
      return err({ code, message: terminal.error.message });
    }
    const labelled = terminal.value.labels[LABEL_OWNER] ?? "";
    if (labelled !== "") {
      return err({
        code: "conflict",
        message: `terminal ${input.terminal} is labelled ${LABEL_OWNER}=${labelled}`,
      });
    }
    const name = this.freeName(
      orchestrator.id,
      input,
      await this.defaultName(terminal.value),
    );
    if (!name.ok) return name;

    const agentId = newId(
      "ag",
      this.gateways.clock.nowMs(),
      (id) => this.agents.byId(id) !== null,
    );
    const label = await this.gateways.herdrCore.terminalLabel(input.terminal, {
      [LABEL_OWNER]: orchestrator.id,
      [LABEL_AGENT]: agentId,
    });
    if (!label.ok) return err({ code: "unavailable", message: label.error.message });

    const source = `${this.ctx.caller.scope}:adopt`;
    const startsAs = startOf(terminal.value);
    this.appender.append(
      {
        type: "AgentAdopted",
        agentId,
        orchestratorId: orchestrator.id,
        name: name.value,
        terminalId: input.terminal,
        startsAs,
      },
      source,
    );
    if (startsAs === "turn_ended") this.wakes.markAtRest(input.terminal, source);
    const adopted = this.agents.byId(agentId);
    if (startsAs !== "working" && adopted !== null) {
      this.wakes.raise(
        orchestrator.id,
        entityKey("agent", adopted.id),
        adopted.version,
        agentWakeText(adopted),
        adopted.state,
      );
    }
    if (adopted !== null) this.handover.forAdoption(adopted, source);
    this.ownership.invalidate();
    return ok({
      agentId,
      name: name.value,
      orchestrator: orchestrator.name,
      terminal: input.terminal,
      state: adopted?.state ?? startsAs,
    });
  }

  /** The Herdr space the terminal sits in names its agent; when the space holds more
   * than one Claude terminal, each is `<space>-<n>` in the order they were started.
   * A terminal in no space, or a list Herdr will not give, falls back to the plain
   * space name or the terminal id. */
  private async defaultName(terminal: HerdrTerminal): Promise<string> {
    if (terminal.space === null) return terminal.terminalId;
    const listed = await this.gateways.herdrCore.terminalList({
      [LABEL_SPACE]: terminal.space.id,
    });
    const others = listed.ok
      ? listed.value.filter(
          (other) => other.claude && other.terminalId !== terminal.terminalId,
        )
      : [];
    if (others.length === 0) return terminal.space.name;
    const position = [terminal, ...others]
      .toSorted(
        (left, right) =>
          startedAt(left) - startedAt(right) ||
          left.terminalId.localeCompare(right.terminalId),
      )
      .findIndex((candidate) => candidate.terminalId === terminal.terminalId);
    return `${terminal.space.name}-${position + 1}`;
  }

  /** The name asked for, or `fallback` with the first free `-n` suffix. */
  private freeName(
    orchestratorId: string,
    input: AdoptInput,
    fallback: string,
  ): Result<string, OperationError> {
    if (input.name !== undefined) {
      if (this.agents.byName(orchestratorId, input.name) === null) return ok(input.name);
      return err({ code: "conflict", message: `an agent named "${input.name}" exists` });
    }
    let candidate = fallback;
    for (
      let suffix = 2;
      this.agents.byName(orchestratorId, candidate) !== null;
      suffix += 1
    ) {
      candidate = `${fallback}-${suffix}`;
    }
    return ok(candidate);
  }
}
