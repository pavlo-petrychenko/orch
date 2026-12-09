import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";

/** Binary files and the hash that names them. `fs` is UTF-8 text only; an image is
 * neither text nor safe to round-trip through a string. */
export type Blobs = {
  /** An error (with the reason) when the file is missing or larger than `maxBytes`, so
   * a caller never holds an unbounded file in memory. */
  readonly read: (path: AbsPath, maxBytes: number) => Promise<Result<Uint8Array, string>>;
  /** Writes the bytes, parents included, unless the file exists already: the name is
   * the content's hash, so an existing file already has these bytes. Atomic (a temp
   * file renamed into place), so a reader never sees half an image. False when the
   * file was there. */
  readonly writeIfAbsent: (path: AbsPath, bytes: Uint8Array) => Promise<boolean>;
  /** The first 16 hex digits of the bytes' SHA-256. */
  readonly digest: (bytes: Uint8Array) => string;
  readonly toBase64: (bytes: Uint8Array) => string;
};
