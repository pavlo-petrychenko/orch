import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import { tryAbsPath } from "@/core/utils/paths.utils.ts";

/** An absolute path for a test, or a thrown error that names the bad one. */
export function abs(raw: string): AbsPath {
  const path = tryAbsPath(raw);
  if (path === null) throw new Error(`not an absolute path: ${raw}`);
  return path;
}
