import { UseCase } from "@/core/base/useCase.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { ok } from "@/core/utils/result.utils.ts";
import type { MessageRoute } from "@/modules/journal/index.ts";
import type {
  AgentMessageInput,
  AgentMessageOutput,
} from "@/modules/messaging/schemas/agentMessage.schema.ts";
import { AgentMessagingService } from "@/modules/messaging/services/agentMessaging.service.ts";

function outcome(route: MessageRoute, to: string): string {
  switch (route) {
    case "direct":
      return `sent to ${to}: it reaches them while they wait, when they are at rest, or at their next stop`;
    case "relay":
      return `your orchestrator is asked to pass it on to ${to}; it does not deliver agent messages itself`;
    case "orchestrator":
      return "sent to your orchestrator as a wake";
  }
}

/** Writes to one agent of the caller's orchestrator, or to the orchestrator. What the
 * orchestrator's policy makes of it is `AgentMessagingService`'s to say. */
export class AgentMessageUseCase extends UseCase<
  AgentMessageInput,
  Result<AgentMessageOutput, OperationError>
> {
  private readonly messaging = this.makeService(AgentMessagingService);

  async execute(
    input: AgentMessageInput,
  ): Promise<Result<AgentMessageOutput, OperationError>> {
    const sender = this.messaging.sender("agent_message");
    if (!sender.ok) return sender;
    const recipient = this.messaging.recipient(sender.value, input.to);
    if (!recipient.ok) return recipient;
    const sent = this.messaging.send(sender.value, recipient.value, input.text);
    return ok({
      id: sent.id,
      from: sender.value.name,
      to: recipient.value.name,
      route: sent.route,
      message: outcome(sent.route, recipient.value.name),
    });
  }
}
