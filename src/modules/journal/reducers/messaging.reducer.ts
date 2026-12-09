import type { Grant } from "@/modules/journal/entities/grant.entity.ts";
import {
  isPendingDelivery,
  type Message,
} from "@/modules/journal/entities/message.entity.ts";
import type { DomainEvent } from "@/modules/journal/schemas/domainEvent.schema.ts";
import type {
  DomainState,
  OutboxEffect,
  ReduceResult,
} from "@/modules/journal/types/journal.typedefs.ts";
import { withGrant, withMessages } from "@/modules/journal/utils/domainState.utils.ts";

type Sent = Extract<DomainEvent, { type: "MessageSent" }>;
type Delivered = Extract<DomainEvent, { type: "MessageDelivered" }>;
type Recorded = Extract<DomainEvent, { type: "GrantRecorded" }>;

/** The outbox row that gets a `direct` message to its recipient agent. */
export function deliveryRow(message: Message, now: number): OutboxEffect {
  return {
    kind: "outbox",
    channel: "deliver_message",
    target: `agent:${message.toAgentId ?? ""}`,
    payload: { kind: "message", messageId: message.id },
    nextAt: now,
  };
}

/** A message is a row, and a `direct` one also a delivery to make. */
export function reduceMessageSent(
  state: DomainState,
  event: Sent,
  seq: number,
  now: number,
): ReduceResult {
  const message: Message = {
    id: `ms-${seq}`,
    orchestratorId: event.orchestratorId,
    kind: "message",
    route: event.route,
    fromAgentId: event.fromAgentId,
    fromName: event.fromName,
    toAgentId: event.toAgentId,
    toName: event.toName,
    text: event.text,
    createdAt: now,
    deliveredAt: null,
    via: null,
  };
  return {
    state: withMessages(state, [message]),
    effects: isPendingDelivery(message) ? [deliveryRow(message, now)] : [],
  };
}

/** The first delivery stands; a second one for the same message changes nothing. */
export function reduceMessageDelivered(
  state: DomainState,
  event: Delivered,
  now: number,
): ReduceResult {
  const message = state.messages.get(event.messageId);
  if (message === undefined || message.deliveredAt !== null)
    return { state, effects: [] };
  return {
    state: withMessages(state, [{ ...message, deliveredAt: now, via: event.via }]),
    effects: [],
  };
}

export function reduceGrantRecorded(
  state: DomainState,
  event: Recorded,
  seq: number,
  now: number,
): ReduceResult {
  const grant: Grant = {
    id: `gr-${seq}`,
    orchestratorId: event.orchestratorId,
    agentId: event.agentId,
    agentName: event.agentName,
    what: event.what,
    scope: event.scope,
    until: event.until,
    createdAt: now,
  };
  return { state: withGrant(state, grant), effects: [] };
}
