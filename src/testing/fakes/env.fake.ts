import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import { tryAbsPath } from "@/core/utils/paths.utils.ts";
import type { Env } from "@/gateways/env/env.typedefs.ts";

export const FAKE_HOME: AbsPath = requireAbs("/home/test");
export const FAKE_CWD: AbsPath = requireAbs("/home/test/project");

function requireAbs(raw: string): AbsPath {
  const path = tryAbsPath(raw);
  if (path === null) throw new Error(`not absolute: ${raw}`);
  return path;
}

/** An `Env` backed by a plain map, with a fake home that is not the real one. */
export function makeEnvFake(
  variables: Readonly<Record<string, string>> = {},
  home: AbsPath = FAKE_HOME,
  cwd: AbsPath = FAKE_CWD,
): Env {
  return {
    get: (name) => variables[name],
    home: () => home,
    cwd: () => cwd,
  };
}
