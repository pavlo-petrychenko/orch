import {
  CONFIG_FILENAME,
  DB_FILENAME,
  IMAGES_DIRNAME,
  UI_DIRNAME,
  DEFAULT_HOME_DIRNAME,
  LOCK_FILENAME,
  LOG_FILENAME,
  SOCKET_FILENAME,
  INSTALL_DIRNAME,
  INSTALL_RECORD_FILENAME,
  SPOOL_DIRNAME,
} from "@/core/constants/paths.constants.ts";
import { SOCKET_PATH_MAX_BYTES } from "@/core/constants/rpc.constants.ts";
import type { AbsPath, OrchPaths } from "@/core/types/paths.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";

function normalizeSegments(raw: string): string {
  const kept: string[] = [];
  for (const segment of raw.split("/")) {
    if (segment === "" || segment === ".") continue;
    if (segment === "..") {
      kept.pop();
      continue;
    }
    kept.push(segment);
  }
  return `/${kept.join("/")}`;
}

/** The only place an `AbsPath` is minted. Returns null for a relative path. */
export function tryAbsPath(raw: string): AbsPath | null {
  if (!raw.startsWith("/")) return null;
  // SAFETY: `raw` starts with "/" and is normalized, which is exactly what the
  // `AbsPath` brand promises.
  return normalizeSegments(raw) as AbsPath;
}

export function joinAbs(base: AbsPath, ...segments: readonly string[]): AbsPath {
  // SAFETY: joining segments onto an absolute path and re-normalizing stays absolute.
  return normalizeSegments(`${base}/${segments.join("/")}`) as AbsPath;
}

export function parentDir(path: AbsPath): AbsPath {
  const index = path.lastIndexOf("/");
  // SAFETY: the parent of an absolute path is absolute ("/" is its own parent).
  return (index <= 0 ? "/" : path.slice(0, index)) as AbsPath;
}

/** Expands a leading `~` against `home`. */
export function expandHome(raw: string, home: AbsPath): string {
  if (raw === "~") return home;
  if (raw.startsWith("~/")) return `${home}/${raw.slice(2)}`;
  return raw;
}

/** `ORCH_HOME` wins over `<home>/.orch`, so a test never touches the real home. */
export function resolveOrchHome(
  override: string | undefined,
  home: AbsPath,
): Result<AbsPath, string> {
  if (override === undefined || override === "") {
    return { ok: true, value: joinAbs(home, DEFAULT_HOME_DIRNAME) };
  }
  const resolved = tryAbsPath(expandHome(override, home));
  if (resolved === null) {
    return { ok: false, error: `ORCH_HOME must be an absolute path, got "${override}"` };
  }
  return { ok: true, value: resolved };
}

export function orchPaths(home: AbsPath): OrchPaths {
  return {
    home,
    config: joinAbs(home, CONFIG_FILENAME),
    socket: joinAbs(home, SOCKET_FILENAME),
    lock: joinAbs(home, LOCK_FILENAME),
    db: joinAbs(home, DB_FILENAME),
    log: joinAbs(home, LOG_FILENAME),
    spool: joinAbs(home, SPOOL_DIRNAME),
    images: joinAbs(home, IMAGES_DIRNAME),
    ui: joinAbs(home, UI_DIRNAME),
    install: joinAbs(home, INSTALL_DIRNAME),
    installRecord: joinAbs(home, INSTALL_RECORD_FILENAME),
  };
}

/** A unix socket path longer than the OS limit fails at `listen` with a confusing
 * error, so it is refused up front with the real reason. */
export function checkSocketPath(socket: AbsPath): Result<AbsPath, string> {
  const bytes = new TextEncoder().encode(socket).length;
  if (bytes > SOCKET_PATH_MAX_BYTES) {
    return {
      ok: false,
      error: `socket path is ${bytes} bytes, over the ${SOCKET_PATH_MAX_BYTES} limit; use a shorter ORCH_HOME: ${socket}`,
    };
  }
  return { ok: true, value: socket };
}

/** `~/x` or `/x` as an `AbsPath`; null for a relative path. */
export function resolveUserPath(raw: string, home: AbsPath): AbsPath | null {
  return tryAbsPath(expandHome(raw.trim(), home));
}

/** True when `path` is `root` or lies under it. */
export function isWithin(path: string, root: string): boolean {
  const base = root.endsWith("/") ? root.slice(0, -1) : root;
  return path === base || path.startsWith(`${base}/`);
}
