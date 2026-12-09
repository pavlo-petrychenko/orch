import { UseCase } from "@/core/base/useCase.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { err, ok } from "@/core/utils/result.utils.ts";
import type {
  NotifyTestInput,
  NotifyTestOutput,
} from "@/modules/telegram/schemas/notifyTest.schema.ts";
import { TelegramService } from "@/modules/telegram/services/telegram.service.ts";
import { escapeHtml } from "@/modules/telegram/utils/escapeHtml.utils.ts";

/** Sends one plain message straight away, from this process, to prove the token and
 * the chat id work. The error says why it failed and never contains the token. */
export class NotifyTestUseCase extends UseCase<
  NotifyTestInput,
  Result<NotifyTestOutput, OperationError>
> {
  private readonly telegram = this.makeService(TelegramService);

  async execute(
    input: NotifyTestInput,
  ): Promise<Result<NotifyTestOutput, OperationError>> {
    const sent = await this.telegram.send(escapeHtml(input.text));
    if (!sent.ok) {
      const code = sent.error.kind === "network" ? "unavailable" : "invalid_input";
      return err({ code, message: `telegram ${sent.error.kind}: ${sent.error.message}` });
    }
    this.gateways.logger.info(`telegram: test message ${sent.value.messageId} sent`);
    return ok({
      messageId: sent.value.messageId,
      chatId: this.config.telegram.chatId ?? "",
    });
  }
}
