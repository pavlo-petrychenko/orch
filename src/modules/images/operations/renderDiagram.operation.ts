import { CALLER_SCOPES } from "@/core/constants/protocol.constants.ts";
import { Operation } from "@/core/decorators/operation.decorator.ts";
import {
  RenderDiagramInputSchema,
  RenderDiagramOutputSchema,
} from "@/modules/images/schemas/renderDiagram.schema.ts";
import { RenderDiagramUseCase } from "@/modules/images/useCases/renderDiagram.useCase.ts";

@Operation({
  name: "images.render_diagram",
  summary: "render a Mermaid or Graphviz diagram to a PNG for an event",
  surfaces: ["rpc", "mcp"],
  scopes: CALLER_SCOPES,
  input: RenderDiagramInputSchema,
  output: RenderDiagramOutputSchema,
  Handler: RenderDiagramUseCase,
  cli: null,
  mcp: {
    toolName: "orch_render_diagram",
    description:
      'Render a diagram to a PNG for an image block of an event. `kind` is "mermaid" or "dot" (Graphviz); `source` is the diagram text. One idea per diagram, left to right, about 15 nodes at most. You get the picture back together with its id: LOOK at it and render again if text is cut or tiny or lines cross. A diagram that does not compile is refused with the compiler\'s error. Use the id as the imageId of an image block in orch_event_create.',
  },
})
export class RenderDiagramOperation {}
