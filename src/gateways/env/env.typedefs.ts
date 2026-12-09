import type { AbsPath } from "@/core/types/paths.typedefs.ts";

/** Process environment as a seam. `home` is the real user home; tests inject their
 * own and never reach the real one. */
export type Env = {
  readonly get: (name: string) => string | undefined;
  readonly home: () => AbsPath;
  readonly cwd: () => AbsPath;
};
