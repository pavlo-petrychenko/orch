import { CALLER_SCOPES } from "@/core/constants/protocol.constants.ts";
import { Operation } from "@/core/decorators/operation.decorator.ts";
import {
  expectArgs,
  formatExpect,
} from "@/modules/agents/formatters/expect.formatter.ts";
import {
  ExpectInputSchema,
  ExpectOutputSchema,
} from "@/modules/agents/schemas/expect.schema.ts";
import { ExpectUseCase } from "@/modules/agents/useCases/expect.useCase.ts";

@Operation({
  name: "agents.expect",
  summary: "wait for something outside the agent, by a deadline",
  surfaces: ["cli", "rpc", "mcp"],
  scopes: CALLER_SCOPES,
  input: ExpectInputSchema,
  output: ExpectOutputSchema,
  Handler: ExpectUseCase,
  cli: {
    path: ["expect"],
    usage: 'expect --what "<what you wait for>" --by <40m|ISO time>',
    flags: [
      { name: "--what", takesValue: true },
      { name: "--by", takesValue: true },
    ],
    hidden: false,
    mapArgs: expectArgs,
    render: formatExpect,
  },
  mcp: {
    toolName: "orch_expect",
    description:
      "Say you are waiting for something outside you (CI, a review, a deploy) and by when: `what` and `by` (a duration like 40m or an ISO time). If it has not arrived by then, orch wakes your orchestrator with what did not arrive.",
  },
})
export class ExpectOperation {}
