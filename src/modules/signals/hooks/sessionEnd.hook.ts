import { Hook } from "@/core/decorators/hook.decorator.ts";
import {
  HookAnswerSchema,
  HookEnvelopeSchema,
} from "@/core/schemas/hookEnvelope.schema.ts";
import { HOOK_TIMEOUT_S } from "@/modules/signals/constants/signals.constants.ts";
import { HookSignalUseCase } from "@/modules/signals/useCases/hookSignal.useCase.ts";

@Hook({
  event: "SessionEnd",
  summary: "an agent whose session ended for good is lost",
  timeoutSeconds: HOOK_TIMEOUT_S,
  input: HookEnvelopeSchema,
  output: HookAnswerSchema,
  Handler: HookSignalUseCase,
})
export class SessionEndHook {}
