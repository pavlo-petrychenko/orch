import { CALLER_SCOPES } from "@/core/constants/protocol.constants.ts";
import { Operation } from "@/core/decorators/operation.decorator.ts";
import {
  HookIngestInputSchema,
  HookIngestOutputSchema,
} from "@/modules/daemon/schemas/hookIngest.schema.ts";
import { HookIngestUseCase } from "@/modules/daemon/useCases/hookIngest.useCase.ts";

@Operation({
  name: "hook.ingest",
  summary: "receive a forwarded Claude Code hook event",
  surfaces: ["rpc"],
  scopes: CALLER_SCOPES,
  input: HookIngestInputSchema,
  output: HookIngestOutputSchema,
  Handler: HookIngestUseCase,
  cli: null,
  mcp: null,
})
export class HookIngestOperation {}
