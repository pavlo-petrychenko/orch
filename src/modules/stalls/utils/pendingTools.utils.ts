import {
  MAX_WHAT_CHARS,
  MS_PER_MINUTE,
  SKIPPED_TOOLS,
} from "@/modules/stalls/constants/stalls.constants.ts";
import {
  ToolCallInputSchema,
  TranscriptLineSchema,
} from "@/modules/stalls/schemas/transcriptLine.schema.ts";

export type TranscriptText = { readonly path: string; readonly text: string };

/** A tool call with no result yet, older than the stall threshold. */
export type Stall = {
  readonly toolUseId: string;
  readonly file: string;
  readonly toolName: string;
  readonly minutes: number;
  readonly what: string;
};

type Pending = Omit<Stall, "minutes"> & { readonly startedAt: number };

function parseLine(line: string) {
  try {
    const parsed = TranscriptLineSchema.safeParse(JSON.parse(line));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Tool calls in one transcript that never got a result. A background call and the
 * skipped tools never count; a call with no timestamp cannot be aged and is left out. */
export function pendingCalls(file: TranscriptText): readonly Pending[] {
  const pending = new Map<string, Pending>();
  for (const line of file.text.split("\n")) {
    const parsed = parseLine(line);
    const content = parsed?.message?.content ?? [];
    for (const block of content) {
      if (block.type === "tool_result" && block.tool_use_id !== undefined) {
        pending.delete(block.tool_use_id);
        continue;
      }
      if (block.type !== "tool_use" || block.id === undefined) continue;
      const name = block.name ?? "";
      const input = ToolCallInputSchema.safeParse(block.input ?? {});
      const background = input.success && input.data.run_in_background === true;
      const startedAt = Date.parse(parsed?.timestamp ?? "");
      if (SKIPPED_TOOLS.includes(name) || background || Number.isNaN(startedAt)) continue;
      const what = input.success
        ? (input.data.command ?? input.data.description ?? JSON.stringify(block.input))
        : "";
      pending.set(block.id, {
        toolUseId: block.id,
        file: file.path.slice(file.path.lastIndexOf("/") + 1),
        toolName: name,
        startedAt,
        what: what.slice(0, MAX_WHAT_CHARS),
      });
    }
  }
  return [...pending.values()];
}

/** Every pending call across a session's transcripts that has waited at least
 * `stallMin` minutes, oldest first. A foreground call ends within 10 minutes (the Bash
 * cap), so one older than that is almost always a prompt nobody sees. */
export function stalledCalls(
  files: readonly TranscriptText[],
  nowMs: number,
  stallMin: number,
): readonly Stall[] {
  return files
    .flatMap(pendingCalls)
    .filter((call) => nowMs - call.startedAt >= stallMin * MS_PER_MINUTE)
    .toSorted((left, right) => left.startedAt - right.startedAt)
    .map((call): Stall => ({
      toolUseId: call.toolUseId,
      file: call.file,
      toolName: call.toolName,
      what: call.what,
      minutes: Math.round((nowMs - call.startedAt) / MS_PER_MINUTE),
    }));
}
