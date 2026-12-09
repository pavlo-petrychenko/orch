import { Operation } from "@/core/decorators/operation.decorator.ts";
import {
  formatNotifyTest,
  notifyTestArgs,
} from "@/modules/telegram/formatters/notifyTest.formatter.ts";
import {
  NotifyTestInputSchema,
  NotifyTestOutputSchema,
} from "@/modules/telegram/schemas/notifyTest.schema.ts";
import { NotifyTestUseCase } from "@/modules/telegram/useCases/notifyTest.useCase.ts";

@Operation({
  name: "telegram.notify_test",
  summary: "send one Telegram message now, to check the token and the chat id",
  surfaces: ["cli"],
  scopes: ["person"],
  input: NotifyTestInputSchema,
  output: NotifyTestOutputSchema,
  Handler: NotifyTestUseCase,
  cli: {
    path: ["notify", "test"],
    usage: 'notify test [--text "<message>"]',
    flags: [{ name: "--text", takesValue: true }],
    hidden: false,
    mapArgs: notifyTestArgs,
    render: formatNotifyTest,
  },
  mcp: null,
})
export class NotifyTestOperation {}
