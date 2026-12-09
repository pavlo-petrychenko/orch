import { CALLER_SCOPES } from "@/core/constants/protocol.constants.ts";
import { Operation } from "@/core/decorators/operation.decorator.ts";
import {
  formatAgentMessage,
  messageArgs,
} from "@/modules/messaging/formatters/agentMessage.formatter.ts";
import {
  AgentMessageInputSchema,
  AgentMessageOutputSchema,
} from "@/modules/messaging/schemas/agentMessage.schema.ts";
import { AgentMessageUseCase } from "@/modules/messaging/useCases/agentMessage.useCase.ts";

@Operation({
  name: "messaging.message",
  summary: "write to another agent of your orchestrator, or to the orchestrator",
  surfaces: ["cli", "rpc", "mcp"],
  scopes: CALLER_SCOPES,
  input: AgentMessageInputSchema,
  output: AgentMessageOutputSchema,
  Handler: AgentMessageUseCase,
  cli: {
    path: ["message"],
    usage: 'message <to> "<text>"',
    flags: [],
    hidden: false,
    mapArgs: messageArgs,
    render: formatAgentMessage,
  },
  mcp: {
    toolName: "agent_message",
    description:
      'Write to another agent of your orchestrator by name, or to the orchestrator with `to` "orchestrator". The other agent reads it as <orch from="you">...</orch>. Depending on your orchestrator\'s policy a message to a sibling agent is delivered to it at once (direct) or only passed to the orchestrator, which decides (via_orchestrator); the result says which. Messages never cross to another orchestrator\'s agents. Keep it short and self-contained: the reader has none of your context.',
  },
})
export class AgentMessageOperation {}
