import { CALLER_SCOPES } from "@/core/constants/protocol.constants.ts";
import { Operation } from "@/core/decorators/operation.decorator.ts";
import {
  formatResume,
  resumeArgs,
} from "@/modules/agents/formatters/resume.formatter.ts";
import {
  ResumeInputSchema,
  ResumeOutputSchema,
} from "@/modules/agents/schemas/resume.schema.ts";
import { ResumeUseCase } from "@/modules/agents/useCases/resume.useCase.ts";

@Operation({
  name: "agents.resume",
  summary: "start a lost agent's session again in its worktree",
  surfaces: ["cli", "rpc", "mcp"],
  scopes: CALLER_SCOPES,
  input: ResumeInputSchema,
  output: ResumeOutputSchema,
  Handler: ResumeUseCase,
  cli: {
    path: ["resume"],
    usage: "resume <agent> [--orchestrator <name>]",
    flags: [{ name: "--orchestrator", takesValue: true }],
    hidden: false,
    mapArgs: resumeArgs,
    render: formatResume,
  },
  mcp: {
    toolName: "agent_resume",
    description:
      "Bring back a `lost` agent you spawned: its session resumes (claude --resume, the same flags) in a new space in its worktree, and it is working again once it starts.",
  },
})
export class ResumeOperation {}
