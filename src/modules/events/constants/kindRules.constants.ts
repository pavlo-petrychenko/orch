import type { KindRule } from "@/modules/events/types/events.typedefs.ts";
import type { QueueEventKind } from "@/modules/journal/index.ts";

/** The required blocks of each kind: the tool description is built from this table and
 * the server refuses an event that misses one, so both always say the same. */
export const KIND_RULES = {
  question: {
    requires: [["text"], ["options"]],
    note: 'text = why it waits on the user; options = 2 to 4, each with its consequence in "detail", mark your pick rec. Add an image or a table when the options differ in shape or numbers.',
  },
  go: {
    requires: [["bullets"], ["text"], ["options"]],
    note: "bullets = what you did; text = why it waits on the user; options = go and hold. Add links to the PRs, and pr_stack for a stack.",
  },
  review: {
    requires: [["text"], ["links"], ["bullets"], ["image", "table"]],
    note: "text = the summary; links = where to try it (preview, local, PR); bullets = how to check it yourself; image or table = the evidence.",
  },
  manual_action: {
    requires: [["text"], ["code", "bullets"]],
    note: "text = why only the user can do it; code = the exact command, or bullets = the exact steps.",
  },
  general: {
    requires: [["text"]],
    note: 'text = what the user should know. The user answers "got it".',
  },
  fyi: {
    requires: [["text"]],
    note: "text = one line. It does not wait: it goes to Activity.",
  },
  permission: {
    requires: [["code"]],
    note: "raised by orch itself from the permission prompt; code = the exact tool call.",
  },
  plan_review: {
    requires: [],
    note: "raised by orch itself when a plan goes to review.",
  },
} as const satisfies Record<QueueEventKind, KindRule>;
