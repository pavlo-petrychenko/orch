import { CALLER_SCOPES } from "@/core/constants/protocol.constants.ts";
import { Operation } from "@/core/decorators/operation.decorator.ts";
import {
  AttachImageInputSchema,
  AttachImageOutputSchema,
} from "@/modules/images/schemas/attachImage.schema.ts";
import { AttachImageUseCase } from "@/modules/images/useCases/attachImage.useCase.ts";

@Operation({
  name: "images.attach_image",
  summary: "put an existing image file in the store for an event",
  surfaces: ["rpc", "mcp"],
  scopes: CALLER_SCOPES,
  input: AttachImageInputSchema,
  output: AttachImageOutputSchema,
  Handler: AttachImageUseCase,
  cli: null,
  mcp: {
    toolName: "orch_attach_image",
    description:
      "Add an image file you already have (a screenshot from the browser tool, a chart) to orch's image store, for an image block of an event. Give its absolute `path`; PNG, JPEG, GIF or WebP, 8 MB at most. You get back an id: use it as the imageId of an image block in orch_event_create.",
  },
})
export class AttachImageOperation {}
