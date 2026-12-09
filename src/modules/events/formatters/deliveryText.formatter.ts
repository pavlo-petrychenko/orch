import type { PersonConfig } from "@/core/schemas/config.schema.ts";
import { optionsOf } from "@/modules/events/utils/blockRules.utils.ts";
import { blocksOf } from "@/modules/events/utils/eventView.utils.ts";
import type { AskMessage, QueueEvent } from "@/modules/journal/index.ts";

function who(by: "person" | "orchestrator" | "agent", person: PersonConfig): string {
  if (by === "person") return person.name;
  return by === "orchestrator" ? "your orchestrator" : "the agent";
}

function oneLine(text: string): string {
  return text.replaceAll(/\s+/g, " ").trim();
}

function answerWords(event: QueueEvent): string {
  const answer = event.answer;
  if (answer === null) return "answered";
  const text = answer.text === null ? "" : oneLine(answer.text);
  switch (answer.action) {
    case "option": {
      const option = optionsOf(blocksOf(event)).find(
        (item) => item.key === answer.option,
      );
      const chose = `chose ${answer.option ?? ""}${option === undefined ? "" : ` (${option.label})`}`;
      return text === "" ? chose : `${chose}: ${text}`;
    }
    case "approve":
      return "approved it";
    case "changes":
      return `asks for changes: ${text}`;
    case "done":
      return "did it";
    case "cannot":
      return text === "" ? "cannot do it" : `cannot do it: ${text}`;
    case "ok":
      return "read it";
    default:
      return `answered: ${text}`;
  }
}

/** What a handed-back event asks of the one it is with: the work, then a new question. */
export function handedBackNext(person: PersonConfig): string {
  return `The event is handed back to you: it no longer waits on ${person.name}. Do the work, then ask again with orch_event_update (new blocks or options; it goes back to ${person.name}), or resolve it with orch_event_resolve.`;
}

/** The line typed into an agent's terminal, or handed over at its Stop, when an
 * answer reaches it. One line: a newline would submit half a message. */
export function formatAnswerDelivery(event: QueueEvent, person: PersonConfig): string {
  const by = who(event.answer === null ? "person" : event.answer.by, person);
  const said = `orch: ${by} answered event ${event.id} ("${oneLine(event.title)}"): ${answerWords(event)}.`;
  return event.answer?.keepOpen === true
    ? `${said} This is work for you, not the final answer. ${handedBackNext(person)}`
    : `${said} Carry on from there.`;
}

/** A message on the Ask thread, for the one it is written to. The event stays open,
 * or is handed back when the person said it needs work first. */
export function formatAskDelivery(
  event: QueueEvent,
  ask: AskMessage,
  command: string,
  person: PersonConfig,
): string {
  const after =
    event.state === "handed_back" && ask.from === "person"
      ? `${person.nameAtStart} says this needs work first. ${handedBackNext(person)}`
      : "The event stays open.";
  return `orch: ${who(ask.from, person)} asks on event ${event.id} ("${oneLine(event.title)}"): ${oneLine(ask.text)} Reply by calling orch_event_ask_reply {"id": "${event.id}", "text": "..."}, or run in Bash: ${command} ask-reply ${event.id} "..." ${after}`;
}

/** The wake an orchestrator gets for an Ask on the event of an agent that can no longer
 * read it: `gone` is how it left (released, closed, lost). */
export function formatAskWake(
  event: QueueEvent,
  ask: AskMessage,
  agent: string,
  gone: string,
  command: string,
  person: PersonConfig,
): string {
  const after =
    event.state === "handed_back"
      ? `${person.nameAtStart} says this needs work first. ${handedBackNext(person)}`
      : "The event stays open.";
  return `${person.nameAtStart} asks on ${event.id} (${agent}, ${gone}): ${oneLine(ask.text)} Event: "${oneLine(event.title)}". Reply by calling orch_event_ask_reply {"id": "${event.id}", "text": "..."}, or run in Bash: ${command} ask-reply ${event.id} "..." ${after}`;
}

/** Told to whoever raised an event that nobody answered and orch removed as stale. */
export function formatExpiryDelivery(event: QueueEvent, person: PersonConfig): string {
  return `orch: event ${event.id} ("${oneLine(event.title)}") was removed because ${person.name} did not answer in time. Decide yourself, or raise it again if it still matters.`;
}
