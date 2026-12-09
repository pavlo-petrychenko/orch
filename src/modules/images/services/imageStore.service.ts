import { Service } from "@/core/base/service.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { joinAbs } from "@/core/utils/paths.utils.ts";
import { err, ok } from "@/core/utils/result.utils.ts";
import { MAX_IMAGE_BYTES } from "@/modules/images/constants/images.constants.ts";
import { sniffImageType } from "@/modules/images/utils/imageType.utils.ts";

export type StoredImage = {
  /** The file name, `<sha16>.<ext>`: what an image block holds. */
  readonly id: string;
  readonly path: AbsPath;
  readonly bytes: number;
  readonly mimeType: string;
};

const ID_PATTERN = /^[0-9a-f]{16}\.(png|jpg|gif|webp)$/;

/** The image store: `<orch home>/images/<sha256 first 16 hex>.<ext>`, named by what is
 * in the file. The same bytes stored twice are one file, so an id never changes, an
 * agent cannot choose a path, and a file already there is never rewritten. */
export class ImageStoreService extends Service {
  async store(bytes: Uint8Array): Promise<Result<StoredImage, OperationError>> {
    if (bytes.length === 0) {
      return err({ code: "invalid_input", message: "the image is empty" });
    }
    if (bytes.length > MAX_IMAGE_BYTES) {
      return err({
        code: "invalid_input",
        message: `the image is ${bytes.length} bytes; the limit is ${MAX_IMAGE_BYTES}`,
      });
    }
    const type = sniffImageType(bytes);
    if (type === null) {
      return err({
        code: "invalid_input",
        message: "not an image orch can show: expected PNG, JPEG, GIF or WebP bytes",
      });
    }
    const { blobs } = this.gateways;
    const id = `${blobs.digest(bytes)}.${type.extension}`;
    const path = joinAbs(this.ctx.paths.images, id);
    await blobs.writeIfAbsent(path, bytes);
    return ok({ id, path, bytes: bytes.length, mimeType: type.mimeType });
  }

  /** Whether an image block's id names a file in the store. */
  async has(id: string): Promise<boolean> {
    if (!ID_PATTERN.test(id)) return false;
    return this.gateways.fs.exists(joinAbs(this.ctx.paths.images, id));
  }

  /** The ids, of those given, that name no file in the store. */
  async missing(ids: readonly string[]): Promise<readonly string[]> {
    const present = await Promise.all(ids.map((id) => this.has(id)));
    return ids.filter((_id, index) => !present[index]);
  }
}
