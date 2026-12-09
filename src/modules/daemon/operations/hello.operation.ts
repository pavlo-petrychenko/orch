import { CALLER_SCOPES } from "@/core/constants/protocol.constants.ts";
import { Operation } from "@/core/decorators/operation.decorator.ts";
import {
  HelloInputSchema,
  HelloOutputSchema,
} from "@/modules/daemon/schemas/hello.schema.ts";
import { HelloUseCase } from "@/modules/daemon/useCases/hello.useCase.ts";

@Operation({
  name: "hello",
  summary: "open a connection: check the protocol version and declare who is calling",
  surfaces: ["rpc"],
  scopes: CALLER_SCOPES,
  input: HelloInputSchema,
  output: HelloOutputSchema,
  Handler: HelloUseCase,
  cli: null,
  mcp: null,
})
export class HelloOperation {}
