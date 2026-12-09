import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";

export type PlanEventLogError = { readonly message: string };

/** What a read of the log found. `fileId` names the file itself (device and inode), so a
 * replaced file reads as another one even when it has grown past the old offset. `size`
 * is the whole file; `text` is the bytes from the offset on, up to a read limit. */
export type PlanEventLogChunk = {
  readonly fileId: string;
  readonly size: number;
  readonly text: string;
};

/** agent-plan-review's `events.jsonl`, followed from a byte offset. Port and adapter
 * only read: that tool is the only writer. */
export type PlanEventLog = {
  /** Null when the file does not exist (yet). */
  readonly read: (
    path: AbsPath,
    fromOffset: number,
  ) => Promise<Result<PlanEventLogChunk | null, PlanEventLogError>>;
  /** Calls `onChange` when something in the file's folder named like the file changes;
   * a rename or a new file counts. Returns what stops the watching. A folder that does
   * not exist yet is not watched: the caller polls too. */
  readonly watch: (path: AbsPath, onChange: () => void) => () => void;
};
