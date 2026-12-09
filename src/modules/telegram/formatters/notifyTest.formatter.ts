import type { ArgsError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { flagValue } from "@/core/utils/args.utils.ts";
import { DEFAULT_TEST_TEXT } from "@/modules/telegram/constants/telegram.constants.ts";
import type {
  NotifyTestInput,
  NotifyTestOutput,
} from "@/modules/telegram/schemas/notifyTest.schema.ts";

/** `notify test [--text "..."]`. */
export function notifyTestArgs(
  tokens: readonly string[],
): Result<NotifyTestInput, ArgsError> {
  return { ok: true, value: { text: flagValue(tokens, "--text") ?? DEFAULT_TEST_TEXT } };
}

export function formatNotifyTest(output: NotifyTestOutput): readonly string[] {
  return [`sent telegram message ${output.messageId} to chat ${output.chatId}`];
}
