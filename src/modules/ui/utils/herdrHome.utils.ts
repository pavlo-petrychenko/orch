import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import { resolveUserPath } from "@/core/utils/paths.utils.ts";
import {
  DEFAULT_HERDR_HOME,
  HERDR_HOME_ENV,
} from "@/modules/ui/constants/ui.constants.ts";

/** The Herdr home a command acts on: the flag, else `HERDR_APP_HOME` (what Herdr itself
 * reads), else `~/.config/herdr-app`. Null for a path that cannot be made absolute. */
export function herdrHomeOf(
  flag: string | null,
  readEnv: (name: string) => string | undefined,
  home: AbsPath,
): AbsPath | null {
  const raw = flag ?? readEnv(HERDR_HOME_ENV) ?? DEFAULT_HERDR_HOME;
  return resolveUserPath(raw, home);
}
