import { CALLER_SCOPES } from "@/core/constants/protocol.constants.ts";
import { Operation } from "@/core/decorators/operation.decorator.ts";
import {
  GrantRecordInputSchema,
  GrantRecordOutputSchema,
} from "@/modules/messaging/schemas/grant.schema.ts";
import { GrantRecordUseCase } from "@/modules/messaging/useCases/grantRecord.useCase.ts";

@Operation({
  name: "messaging.grant_record",
  summary: "record what one of your agents may do",
  surfaces: ["rpc", "mcp"],
  scopes: CALLER_SCOPES,
  input: GrantRecordInputSchema,
  output: GrantRecordOutputSchema,
  Handler: GrantRecordUseCase,
  cli: null,
  mcp: {
    toolName: "orch_grant_record",
    description:
      'Record what the user allowed one of your agents to do: `agent` (its name), `what` in their words ("deploy to stage", "write to the prod DB"), an optional `scope` that narrows it (a repo, an environment), and an optional `until` (a duration like 4h, or an ISO time). The agent reads it in orch_status. It is a record only: nothing stops the agent from doing more, so keep `what` exact and never widen it.',
  },
})
export class GrantRecordOperation {}
