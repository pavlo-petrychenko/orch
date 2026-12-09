import type { AbsPath } from "@/core/types/paths.typedefs.ts";

export type FileStat = {
  readonly mtimeMs: number;
  readonly size: number;
  readonly isDirectory: boolean;
  readonly isFile: boolean;
};

/** All filesystem I/O the rest of the codebase performs. Every path is an `AbsPath`
 * and every file is UTF-8 text. */
export type FileSystem = {
  readonly readFile: (path: AbsPath) => Promise<string>;
  readonly writeFile: (path: AbsPath, contents: string) => Promise<void>;
  /** Creates the file only if it does not exist yet; false when it already does.
   * Atomic, so it is the primitive a lock file is built on. */
  readonly writeExclusive: (path: AbsPath, contents: string) => Promise<boolean>;
  readonly appendFile: (path: AbsPath, contents: string) => Promise<void>;
  /** Names only, one level deep. */
  readonly readDir: (path: AbsPath) => Promise<readonly string[]>;
  readonly stat: (path: AbsPath) => Promise<FileStat>;
  readonly exists: (path: AbsPath) => Promise<boolean>;
  /** Recursive and idempotent. */
  readonly mkdir: (path: AbsPath) => Promise<void>;
  /** Recursive and idempotent; a missing path is not an error. */
  readonly remove: (path: AbsPath) => Promise<void>;
  /** Atomic on one filesystem: the tmp-then-rename pattern relies on it. */
  readonly rename: (from: AbsPath, to: AbsPath) => Promise<void>;
  readonly chmod: (path: AbsPath, mode: number) => Promise<void>;
  /** Makes `path` a symbolic link to `target`. Fails when `path` exists. */
  readonly symlink: (target: AbsPath, path: AbsPath) => Promise<void>;
  /** Where the link at `path` points; null when `path` is missing or not a link. */
  readonly readLink: (path: AbsPath) => Promise<string | null>;
};
