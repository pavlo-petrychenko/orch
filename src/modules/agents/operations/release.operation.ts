import { CALLER_SCOPES } from "@/core/constants/protocol.constants.ts";
import { Operation } from "@/core/decorators/operation.decorator.ts";
import {
  formatRelease,
  releaseArgs,
} from "@/modules/agents/formatters/release.formatter.ts";
import {
  ReleaseInputSchema,
  ReleaseOutputSchema,
} from "@/modules/agents/schemas/release.schema.ts";
import { ReleaseUseCase } from "@/modules/agents/useCases/release.useCase.ts";

@Operation({
  name: "agents.release",
  summary: "stop supervising an agent; its terminal and session are left as they are",
  surfaces: ["cli", "rpc", "mcp"],
  scopes: CALLER_SCOPES,
  input: ReleaseInputSchema,
  output: ReleaseOutputSchema,
  Handler: ReleaseUseCase,
  cli: {
    path: ["release"],
    usage: "release <agent id or name> [--orchestrator <name>]",
    flags: [{ name: "--orchestrator", takesValue: true }],
    hidden: false,
    mapArgs: releaseArgs,
    render: formatRelease,
  },
  mcp: {
    toolName: "agent_release",
    description:
      "Stop supervising an agent without touching its session: use it for an agent whose terminal is already gone (state lost, or removed from Herdr), or one the user took over and now drives themselves. orch removes its labels and forgets it; nothing is archived, killed or closed. For an agent whose work is done and whose session should end, use `agent_close` instead.",
  },
})
export class ReleaseOperation {}
