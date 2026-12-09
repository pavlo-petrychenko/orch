import { watch } from "node:fs";
import * as nodeFs from "node:fs/promises";
import { basename } from "node:path";

import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { parentDir } from "@/core/utils/paths.utils.ts";

import type {
  PlanEventLog,
  PlanEventLogChunk,
  PlanEventLogError,
} from "./planEventLog.typedefs.ts";

/** One read never takes more than this, so a log that grew while the daemon was off is
 * caught up in several passes, not one large allocation. */
const MAX_READ_BYTES = 1_048_576;

/** The real `PlanEventLog`, over `node:fs`. */
export class PlanEventLogAdapter implements PlanEventLog {
  async read(
    path: AbsPath,
    fromOffset: number,
  ): Promise<Result<PlanEventLogChunk | null, PlanEventLogError>> {
    let handle: nodeFs.FileHandle | null = null;
    try {
      handle = await nodeFs.open(path, "r");
      const stat = await handle.stat();
      const start = Math.min(fromOffset, stat.size);
      const length = Math.min(stat.size - start, MAX_READ_BYTES);
      const bytes = Buffer.alloc(length);
      await handle.read(bytes, 0, length, start);
      return {
        ok: true,
        value: {
          fileId: `${stat.dev}:${stat.ino}`,
          size: stat.size,
          text: bytes.toString("utf8"),
        },
      };
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "ENOENT") {
        return { ok: true, value: null };
      }
      const message = error instanceof Error ? error.message : String(error);
      return { ok: false, error: { message } };
    } finally {
      await handle?.close();
    }
  }

  watch(path: AbsPath, onChange: () => void): () => void {
    const name = basename(path);
    try {
      const watcher = watch(parentDir(path), (_event, changed) => {
        if (changed === null || changed === name) onChange();
      });
      watcher.on("error", () => undefined);
      return () => watcher.close();
    } catch {
      return () => undefined;
    }
  }
}
