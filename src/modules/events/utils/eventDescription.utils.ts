import { CREATABLE_KINDS } from "@/modules/events/constants/events.constants.ts";
import { KIND_RULES } from "@/modules/events/constants/kindRules.constants.ts";
import { requiredText } from "@/modules/events/utils/blockRules.utils.ts";

/** The `event_create` tool description. The kinds and their required blocks come from
 * the same table the server checks, so what an agent reads is what is enforced. */
export function describeEventCreate(): string {
  const kinds = CREATABLE_KINDS.map(
    (kind) => `- ${kind}: ${requiredText(kind)}. ${KIND_RULES[kind].note}`,
  );
  return [
    "Put an item in front of the user. Use it whenever you need a person: a decision, a manual action, a merge or deploy go, a review of a finished feature, or a heads-up. Never use AskUserQuestion: orch blocks it and tells you to come here. Plans go through agent-plan-review, not here.",
    "Write for a reader who has not followed your session: title = the question or the action (90 characters at most); line = why it waits, one sentence.",
    "Required blocks per kind (the call is refused without them):",
    ...kinds,
    "Priority: 1 = blocks other work, 2 = blocks only you (the default), 3 = nothing waits on it yet. Draw a diagram with render_diagram and use its id in an image block.",
    "After it is created, keep working on whatever does not depend on the answer, then call event_wait with the id. The user's answer comes back there; if you are not waiting, orch types it to you when you are at rest.",
  ].join("\n");
}
