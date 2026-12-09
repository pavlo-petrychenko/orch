import { Operation } from "@/core/decorators/operation.decorator.ts";
import {
  closeOrchestratorArgs,
  formatCloseOrchestrator,
} from "@/modules/orchestrators/formatters/closeOrchestrator.formatter.ts";
import {
  CloseOrchestratorInputSchema,
  CloseOrchestratorOutputSchema,
} from "@/modules/orchestrators/schemas/closeOrchestrator.schema.ts";
import { CloseOrchestratorUseCase } from "@/modules/orchestrators/useCases/closeOrchestrator.useCase.ts";

@Operation({
  name: "orchestrators.close",
  summary:
    "close an orchestrator for good: its agents, archive, transcript, terminal, space, wakes and timers",
  surfaces: ["cli", "rpc", "mcp"],
  scopes: ["person"],
  input: CloseOrchestratorInputSchema,
  output: CloseOrchestratorOutputSchema,
  Handler: CloseOrchestratorUseCase,
  cli: {
    path: ["close-orchestrator"],
    usage: "close-orchestrator <name> [--agents release|close]",
    flags: [{ name: "--agents", takesValue: true }],
    hidden: false,
    mapArgs: closeOrchestratorArgs,
    render: formatCloseOrchestrator,
  },
  mcp: {
    toolName: "orchestrator_close",
    description:
      "Close an orchestrator for good (only the user's own session may call it). Its live agents are released (`agents: release`, the default: their sessions stay) or closed (`agents: close`, as agent_close does, worktrees kept); the orchestrator is archived so orch never restarts it; its transcript is archived; its terminal is killed and its Herdr space closed; its open wakes are acked and its wake_me timers cancelled. Its open events stay until resolved. Closing again does nothing. Use `orch archive` to only stop supervising it.",
  },
})
export class CloseOrchestratorOperation {}
