import { createHash, randomUUID } from "node:crypto";
import * as nodeFs from "node:fs/promises";

import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { parentDir } from "@/core/utils/paths.utils.ts";

import type { Blobs } from "./blobs.typedefs.ts";

const DIGEST_HEX_CHARS = 16;
const TEMP_SUFFIX_CHARS = 8;

/** The real `Blobs`, over `node:fs/promises` and `node:crypto`. */
export class BlobsAdapter implements Blobs {
  async read(path: AbsPath, maxBytes: number): Promise<Result<Uint8Array, string>> {
    try {
      const { size } = await nodeFs.stat(path);
      if (size > maxBytes) {
        return {
          ok: false,
          error: `${path} is ${size} bytes, over the ${maxBytes} byte limit`,
        };
      }
      return { ok: true, value: new Uint8Array(await nodeFs.readFile(path)) };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  }

  async writeIfAbsent(path: AbsPath, bytes: Uint8Array): Promise<boolean> {
    try {
      await nodeFs.access(path);
      return false;
    } catch {
      await nodeFs.mkdir(parentDir(path), { recursive: true });
    }
    const temp = `${path}.${randomUUID().slice(0, TEMP_SUFFIX_CHARS)}.tmp`;
    await nodeFs.writeFile(temp, bytes);
    await nodeFs.rename(temp, path);
    return true;
  }

  digest(bytes: Uint8Array): string {
    return createHash("sha256").update(bytes).digest("hex").slice(0, DIGEST_HEX_CHARS);
  }

  toBase64(bytes: Uint8Array): string {
    return Buffer.from(bytes).toString("base64");
  }
}
