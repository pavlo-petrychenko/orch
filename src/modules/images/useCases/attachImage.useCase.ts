import { UseCase } from "@/core/base/useCase.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { expandHome, tryAbsPath } from "@/core/utils/paths.utils.ts";
import { err, ok } from "@/core/utils/result.utils.ts";
import { MAX_IMAGE_BYTES } from "@/modules/images/constants/images.constants.ts";
import type {
  AttachImageInput,
  AttachImageOutput,
} from "@/modules/images/schemas/attachImage.schema.ts";
import { ImageStoreService } from "@/modules/images/services/imageStore.service.ts";

/** Copies an image file the agent already has (a screenshot) into the store. */
export class AttachImageUseCase extends UseCase<
  AttachImageInput,
  Result<AttachImageOutput, OperationError>
> {
  private readonly store = this.makeService(ImageStoreService);

  async execute(
    input: AttachImageInput,
  ): Promise<Result<AttachImageOutput, OperationError>> {
    const path = tryAbsPath(expandHome(input.path, this.gateways.env.home()));
    if (path === null) {
      return err({
        code: "invalid_input",
        message: `give an absolute path to the image, not "${input.path}"`,
      });
    }
    const bytes = await this.gateways.blobs.read(path, MAX_IMAGE_BYTES);
    if (!bytes.ok) {
      return err({
        code: "invalid_input",
        message: `cannot read ${path}: ${bytes.error}`,
      });
    }
    const stored = await this.store.store(bytes.value);
    if (!stored.ok) return stored;
    return ok({
      id: stored.value.id,
      path: stored.value.path,
      bytes: stored.value.bytes,
      note: `Use id "${stored.value.id}" as the imageId of an image block.`,
    });
  }
}
