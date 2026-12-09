import { Hook } from "@/core/decorators/hook.decorator.ts";
import {
  HookAnswerSchema,
  HookEnvelopeSchema,
} from "@/core/schemas/hookEnvelope.schema.ts";
import { PERMISSION_TIMEOUT_S } from "@/modules/signals/constants/signals.constants.ts";
import { HookSignalUseCase } from "@/modules/signals/useCases/hookSignal.useCase.ts";

@Hook({
  event: "PermissionRequest",
  summary: "an agent waits on a permission prompt; blocks for the user's answer",
  timeoutSeconds: PERMISSION_TIMEOUT_S,
  input: HookEnvelopeSchema,
  output: HookAnswerSchema,
  Handler: HookSignalUseCase,
})
export class PermissionRequestHook {}
