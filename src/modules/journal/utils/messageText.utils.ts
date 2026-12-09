import { formatDurationMs } from "@/core/utils/duration.utils.ts";
import { ORCH_COMMAND_TOKEN } from "@/modules/journal/constants/journal.constants.ts";
import type { Message } from "@/modules/journal/entities/message.entity.ts";
import { shortTime } from "@/modules/journal/utils/agentText.utils.ts";

/** One line: a newline typed into a terminal would submit half a message. */
export function oneLine(text: string): string {
  return text.replaceAll(/\s+/g, " ").trim();
}

/** What the recipient reads: a message is wrapped in `<orch from="...">` so it is clear
 * orch carried it and who wrote it; a notice is orch's own line. */
export function messageDeliveryText(message: Message, command: string): string {
  const text = oneLine(message.text);
  return message.kind === "notice"
    ? text.replaceAll(ORCH_COMMAND_TOKEN, command)
    : `<orch from="${message.fromName}">${text}</orch>`;
}

/** The wake body for a message an agent sent to the orchestrator. */
export function toOrchestratorWake(fromName: string, text: string): string {
  return `${fromName} writes: ${oneLine(text)}`;
}

/** The wake body when an agent asks the orchestrator to pass a message on. */
export function relayWake(fromName: string, toName: string, text: string): string {
  return `${fromName} asks to tell ${toName}: ${oneLine(text)}`;
}

/** The Activity line of a message. */
export function messageTitle(fromName: string, toName: string, text: string): string {
  return `${fromName} → ${toName}: ${oneLine(text)}`;
}

export function lockGrantedText(
  name: string,
  reason: string,
  expiresAt: number,
  ttlMs: number,
): string {
  const why = reason === "" ? "" : ` (${oneLine(reason)})`;
  return `orch: lock "${name}" is yours now${why}, for ${formatDurationMs(ttlMs)} until ${shortTime(expiresAt)}. Do the work, then give it back by calling orch_lock_release {"name": "${name}"}, or run in Bash: ${ORCH_COMMAND_TOKEN} lock release ${name}`;
}

export function lockExpiredText(name: string, ttlMs: number): string {
  return `orch: your lock "${name}" ran out after ${formatDurationMs(ttlMs)} and was taken back. Stop using what it guards. If you still need it, ask again by calling orch_lock_acquire, or run in Bash: ${ORCH_COMMAND_TOKEN} lock acquire ${name} --reason "<why>" --ttl 30m`;
}
