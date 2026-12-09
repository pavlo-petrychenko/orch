import { homedir } from "node:os";

import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import { tryAbsPath } from "@/core/utils/paths.utils.ts";

import type { Env } from "./env.typedefs.ts";

function requireAbsolute(raw: string, what: string): AbsPath {
  const path = tryAbsPath(raw);
  if (path === null) throw new Error(`${what} is not absolute: ${raw}`);
  return path;
}

export class EnvAdapter implements Env {
  get(name: string): string | undefined {
    return process.env[name];
  }

  home(): AbsPath {
    return requireAbsolute(homedir(), "home directory");
  }

  cwd(): AbsPath {
    return requireAbsolute(process.cwd(), "working directory");
  }
}
