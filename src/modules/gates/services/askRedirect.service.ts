import { Service } from "@/core/base/service.base.ts";
import type { JsonValue } from "@/core/types/json.typedefs.ts";
import { EventsService } from "@/modules/events/index.ts";
import { PersonActivityService } from "@/modules/gates/services/personActivity.service.ts";
import { askDraft } from "@/modules/gates/utils/askDraft.utils.ts";
import { denyTool } from "@/modules/gates/utils/claudeOutput.utils.ts";
import { OrchCommandService } from "@/modules/wakes/index.ts";

/** Who asked: an agent, or an orchestrator with its own terminal. */
export type Asker = {
  readonly orchestratorId: string;
  readonly agentId: string | null;
  readonly name: string;
  readonly terminalId: string;
};

/** AskUserQuestion becomes `question` events, one per question. An agent's always does: nobody reads its
 * screen. An orchestrator's is let through while the person is typing into that terminal,
 * since the person sees it there, and redirected otherwise. The refusal names the event, so the
 * agent knows where the answer will come from. */
export class AskRedirectService extends Service {
  private readonly events = this.makeService(EventsService);
  private readonly person = this.makeShared(PersonActivityService);
  private readonly command = this.makeShared(OrchCommandService);

  /** The PreToolUse answer that refuses the call, or null to let it through. */
  redirect(asker: Asker, toolInput: JsonValue): JsonValue | null {
    if (asker.agentId === null && this.person.isActive(asker.terminalId)) return null;
    const text = JSON.stringify(toolInput) ?? "";
    const key = `ask:${asker.terminalId}:${this.gateways.blobs.digest(new TextEncoder().encode(text))}`;
    const raiser = {
      orchestratorId: asker.orchestratorId,
      agentId: asker.agentId,
      terminalId: asker.terminalId,
    };
    const ids = askDraft(toolInput, asker.name, key).map(
      (draft) => this.events.createByHook(raiser, draft).event.id,
    );
    return denyTool(
      asker.agentId === null ? this.orchestratorText(ids) : this.agentText(ids),
    );
  }

  private orchestratorText(ids: readonly string[]): string {
    const { name, nameAtStart } = this.config.person;
    const [only] = ids;
    if (ids.length === 1) {
      return `${nameAtStart} is not at this terminal right now. Asked ${name} through orch as event ${only}. Do not wait for it inside this turn: carry on, or end your turn; orch types the answer to you.`;
    }
    return `${nameAtStart} is not at this terminal right now. Asked ${name} through orch as ${ids.length} events, one per question, in order: ${ids.join(", ")}. Do not wait for them inside this turn: carry on, or end your turn; orch types the answer to each question as its event is answered, and names the question.`;
  }

  private agentText(ids: readonly string[]): string {
    const command = this.command.command();
    const use =
      "Use orch_event_create for your questions from now on, not AskUserQuestion.";
    const [only] = ids;
    if (ids.length === 1) {
      return `Asked ${this.config.person.name} through orch as event ${only}; wait for it by calling orch_event_wait {"id": "${only}"}, or run in Bash: ${command} event-wait ${only}. ${use}`;
    }
    const waits = ids.map((id) => `${command} event-wait ${id}`).join("; ");
    return `Asked ${this.config.person.name} through orch as ${ids.length} events, one per question, in order: ${ids.join(", ")}; wait for each by calling orch_event_wait {"id": "<event id>"}, or run in Bash: ${waits}. ${use}`;
  }
}
