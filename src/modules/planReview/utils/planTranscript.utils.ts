import { isPlanReviewTool, isPlanSubmit } from "@/modules/gates/index.ts";
import {
  parseTranscriptEntry,
  type TranscriptBlock,
  type TranscriptEntry,
} from "@/modules/planReview/schemas/planTranscript.schema.ts";

/** What the end of an agent's transcript says about the time after a plan was sent. */
export type TranscriptActivity = {
  /** When the first prompt after the plan came (ms), or null when none did. */
  readonly promptAt: number | null;
  /** The tool the agent called last, or null when the text holds no tool call. */
  readonly lastTool: string | null;
  /** A `plan_review_check` for the review is still running: its call has no result yet,
   * or its result only said it moved to the background and no notice of its end came. */
  readonly checkRunning: boolean;
};

/** What Claude Code answers a long tool call with after 120 s: the call goes on as a
 * background task, whose end arrives later as a `<task-notification>`. */
const BACKGROUND_TASK = /moved to the background as task (\w+)/;

/** Text that sits in a `user` message but is not a prompt from a person or from orch:
 * Claude Code's notice that a background task ended, and a local command's output. */
const NOT_A_PROMPT = [
  "<task-notification>",
  "<local-command-stdout>",
  "[Request interrupted",
];

function textsOf(entry: TranscriptEntry): readonly string[] {
  return (entry.message?.content ?? []).flatMap((block: TranscriptBlock) =>
    block.type === "text" && block.text !== undefined ? [block.text] : [],
  );
}

/** A `user` line that is a real prompt: it holds text, is not Claude Code's own note
 * (`isMeta`, such as the Stop hook's feedback), and is not a tool result or a task
 * notice. */
function isPrompt(entry: TranscriptEntry): boolean {
  if (entry.type !== "user" || entry.isMeta === true) return false;
  const texts = textsOf(entry).filter((text) => text.trim() !== "");
  return (
    texts.length > 0 &&
    texts.every((text) => !NOT_A_PROMPT.some((mark) => text.trimStart().startsWith(mark)))
  );
}

function toolOf(entry: TranscriptEntry): string | null {
  if (entry.type !== "assistant") return null;
  const calls = (entry.message?.content ?? []).filter(
    (block) => block.type === "tool_use",
  );
  return calls.at(-1)?.name ?? null;
}

/** Whether a plan review call for `reviewId` has not finished. A submit comes back at
 * once, so it is running only until its result is written; a check for the review may
 * go on as a background task, which ends with a notice naming the task, or with a
 * `TaskStop` of it. */
function isCheckRunning(entries: readonly TranscriptEntry[], reviewId: string): boolean {
  const blocks = entries.flatMap((entry) => entry.message?.content ?? []);
  const results = new Map(
    blocks.flatMap((block) =>
      block.type === "tool_result" && block.tool_use_id !== undefined
        ? [[block.tool_use_id, block.content ?? ""] as const]
        : [],
    ),
  );
  const noticeText = entries
    .filter((entry) => entry.type === "user")
    .flatMap((entry) => (entry.message?.content ?? []).map((block) => block.text ?? ""))
    .join("\n");
  const stopped = new Set(
    blocks.flatMap((block) =>
      block.type === "tool_use" && block.name === "TaskStop"
        ? [block.input?.task_id ?? ""]
        : [],
    ),
  );
  return blocks.some((block) => {
    if (block.type !== "tool_use" || block.id === undefined) return false;
    const name = block.name ?? "";
    if (!isPlanReviewTool(name)) return false;
    if (!isPlanSubmit(name) && block.input?.reviewId !== reviewId) return false;
    const result = results.get(block.id);
    if (result === undefined) return true;
    const task = BACKGROUND_TASK.exec(result)?.[1];
    return (
      task !== undefined &&
      !stopped.has(task) &&
      !noticeText.includes(`<task-id>${task}</task-id>`)
    );
  });
}

/** Reads the lines of a transcript (or its tail) once: the first real prompt written
 * after `sinceMs`, the last tool the agent called, and whether a check of `reviewId` is
 * still running. A subagent's lines are not the agent's own. */
export function transcriptActivity(
  text: string,
  sinceMs: number,
  reviewId: string,
): TranscriptActivity {
  const entries = text.split("\n").flatMap((line) => {
    const entry = line === "" ? null : parseTranscriptEntry(line);
    return entry === null || entry.isSidechain === true ? [] : [entry];
  });
  const promptTimes = entries.flatMap((entry) => {
    const at = Date.parse(entry.timestamp ?? "");
    return isPrompt(entry) && at > sinceMs ? [at] : [];
  });
  const tools = entries.flatMap((entry) => toolOf(entry) ?? []);
  return {
    promptAt: promptTimes[0] ?? null,
    lastTool: tools.at(-1) ?? null,
    checkRunning: isCheckRunning(entries, reviewId),
  };
}
