import { createHash } from "node:crypto";

import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import type { Blobs } from "@/gateways/blobs/blobs.typedefs.ts";

export type BlobsFake = Blobs & {
  /** Every file by path, for assertions and for seeding what a compiler "wrote". */
  readonly files: Map<string, Uint8Array>;
};

/** An in-memory `Blobs` with the real hash, so a golden id matches the adapter's. */
export function makeBlobsFake(): BlobsFake {
  const files = new Map<string, Uint8Array>();
  return {
    files,
    read: (path: AbsPath, maxBytes: number) => {
      const bytes = files.get(path);
      if (bytes === undefined) {
        return Promise.resolve({
          ok: false as const,
          error: `ENOENT: no such file or directory, '${path}'`,
        });
      }
      if (bytes.length > maxBytes) {
        return Promise.resolve({
          ok: false as const,
          error: `${path} is ${bytes.length} bytes, over the ${maxBytes} byte limit`,
        });
      }
      return Promise.resolve({ ok: true as const, value: bytes });
    },
    writeIfAbsent: (path: AbsPath, bytes: Uint8Array) => {
      if (files.has(path)) return Promise.resolve(false);
      files.set(path, bytes);
      return Promise.resolve(true);
    },
    digest: (bytes: Uint8Array) =>
      createHash("sha256").update(bytes).digest("hex").slice(0, 16),
    toBase64: (bytes: Uint8Array) => Buffer.from(bytes).toString("base64"),
  };
}
