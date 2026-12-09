import { UseCase } from "@/core/base/useCase.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { ok } from "@/core/utils/result.utils.ts";
import { MAX_INLINE_BYTES } from "@/modules/images/constants/images.constants.ts";
import type {
  RenderDiagramInput,
  RenderDiagramOutput,
} from "@/modules/images/schemas/renderDiagram.schema.ts";
import { DiagramRenderService } from "@/modules/images/services/diagramRender.service.ts";

const LOOK = "Look at the picture: re-render if text is cut or tiny or lines cross.";

/** Renders a diagram and hands the PNG back with its id, for an image block. */
export class RenderDiagramUseCase extends UseCase<
  RenderDiagramInput,
  Result<RenderDiagramOutput, OperationError>
> {
  private readonly renderer = this.makeService(DiagramRenderService);

  async execute(
    input: RenderDiagramInput,
  ): Promise<Result<RenderDiagramOutput, OperationError>> {
    const rendered = await this.renderer.render(input.kind, input.source);
    if (!rendered.ok) return rendered;
    const stored = rendered.value;
    const inline = stored.bytes <= MAX_INLINE_BYTES;
    const read = inline
      ? await this.gateways.blobs.read(stored.path, MAX_INLINE_BYTES)
      : null;
    const bytes = read?.ok === true ? read.value : null;
    return ok({
      id: stored.id,
      path: stored.path,
      bytes: stored.bytes,
      note: inline
        ? `Use id "${stored.id}" as the imageId of an image block. ${LOOK}`
        : `Stored as "${stored.id}" but too big to show here (${stored.bytes} bytes); simplify the diagram.`,
      image:
        bytes === null
          ? null
          : { mimeType: stored.mimeType, data: this.gateways.blobs.toBase64(bytes) },
    });
  }
}
