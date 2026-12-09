import { UseCase } from "@/core/base/useCase.base.ts";
import { ORCH_VERSION } from "@/core/constants/version.constants.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { ok } from "@/core/utils/result.utils.ts";
import { TRANSPORT_ENTRIES } from "@/modules/meta/constants/help.constants.ts";
import type { HelpInput, HelpOutput } from "@/modules/meta/schemas/help.schema.ts";

/** Builds the help from the registry, so a command added to the wiring shows up with
 * no second list to keep in sync. */
export class HelpUseCase extends UseCase<HelpInput, Result<HelpOutput, OperationError>> {
  async execute(_input: HelpInput): Promise<Result<HelpOutput, OperationError>> {
    const operations = this.ctx.registry.operations;
    const commands = operations
      .flatMap((operation) =>
        operation.cli === null || operation.cli.hidden
          ? []
          : [{ usage: operation.cli.usage, summary: operation.summary }],
      )
      .toSorted((left, right) => left.usage.localeCompare(right.usage));
    const mcpTools = operations
      .flatMap((operation) => (operation.mcp === null ? [] : [operation.mcp]))
      .map((mcp) => ({ name: mcp.toolName, description: mcp.description }))
      .toSorted((left, right) => left.name.localeCompare(right.name));
    return ok({
      version: ORCH_VERSION,
      commands,
      transports: TRANSPORT_ENTRIES.map(({ usage, summary }) => ({ usage, summary })),
      mcpTools,
    });
  }
}
