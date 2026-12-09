import type {
  DELIVERY_VIAS,
  MESSAGE_KINDS,
  MESSAGE_ROUTES,
} from "@/modules/journal/constants/journal.constants.ts";

export type MessageRoute = (typeof MESSAGE_ROUTES)[number];
export type MessageKind = (typeof MESSAGE_KINDS)[number];
export type MessageVia = (typeof DELIVERY_VIAS)[number];

/** Words from one party to another, or orch's own notice to an agent. The names are
 * kept as they were when it was sent, so a later rename does not rewrite history. A
 * sender with no agent id is the orchestrator (or orch itself for a notice); so is a
 * recipient with none. */
export type Message = {
  readonly id: string;
  readonly orchestratorId: string;
  readonly kind: MessageKind;
  readonly route: MessageRoute;
  readonly fromAgentId: string | null;
  readonly fromName: string;
  readonly toAgentId: string | null;
  readonly toName: string;
  readonly text: string;
  readonly createdAt: number;
  readonly deliveredAt: number | null;
  readonly via: MessageVia | null;
};

/** Waits to be typed to, or handed over at the Stop of, its recipient agent. */
export function isPendingDelivery(message: Message): boolean {
  return (
    message.route === "direct" &&
    message.toAgentId !== null &&
    message.deliveredAt === null
  );
}
