# modules/telegram

Telegram in HTML parse mode: one message per event out, and (with `telegram.replies`, on by
default) the person's replies and buttons back. Config `[telegram]`: `chat_id`, and the token from
`token_env` or `token_file` (with `token_key` when the file is JSON). The token is read only by
the `telegramHttp` adapter and never logged or printed.

- `services/telegram` - one send to the chat, inside the rate limit, with a keyboard and as a reply; a send `about` an event or orchestrator is kept in `repositories/telegramMessage` (`telegram_messages`, by Telegram message id, with its html); `edit` replaces a sent message
- `services/telegramChannel` - the `telegram` outbox channel: every row is its own message, in order; `event_ping` (a re-ping from the second), `ask_reply` (a line of the Ask thread, only for an event that is in the chat), `not_answering`, `orchestrator_lost`, `digest`
- `services/telegramPoller` - the daemon's long-poll loop (`getUpdates`, 25 s); offset in `repositories/telegramOffset`
- `services/telegramInbox` - one update, as the person: runs `queue.answer` or `queue.ask`, writes to an orchestrator (`AgentMessagingService.sendFromPerson`), turns an answer into keep-open, edits the message of a pressed button
- `utils/telegramReply` - reads an update by the message it replies to (a lookup), never by a typed id: `answer`, `ask`, `tell`, `keepOpen`, `note`, `refuse`; callback data `a:<event>:<key>` and `k`
- `utils/eventKeyboard` - the buttons of an event: options, or its kind's actions, or Open plan
- `formatters/eventPing` - the event message (kind icon, title, source, context, options, hint, `ev-` footer); `agentText` - `💬 name` and a quote; `notAnswering`, `orchestratorLost`, `digest` - `⚙️ orch` lines; `replyOutcome` - the confirmations
- `utils/escapeHtml` - escape `&`, `<`, `>` in every text that is not markup; `utils/span` - `2h 30m`, `6 min`
- `operations/notifyTest` - `orch notify test [--text ...]`: sends from the CLI process, no daemon
