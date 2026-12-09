import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import { tryAbsPath } from "@/core/utils/paths.utils.ts";

export type TempDir = {
  readonly path: AbsPath;
  readonly remove: () => void;
};

/** Resolved to its real location: on macOS the OS temp root is itself a symlink into
 * `/private`, and a spawned process reports the resolved form. Keep the prefix short:
 * a unix socket path inside it must stay under the OS limit. */
export function createTempDir(prefix: string): TempDir {
  const real = realpathSync(mkdtempSync(join(tmpdir(), `${prefix}-`)));
  const path = tryAbsPath(real);
  if (path === null) throw new Error(`temp dir is not absolute: ${real}`);
  return { path, remove: () => rmSync(real, { recursive: true, force: true }) };
}
