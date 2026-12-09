import { UseCase } from "@/core/base/useCase.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { err, ok } from "@/core/utils/result.utils.ts";
import type {
  ConfigGetInput,
  ConfigGetOutput,
} from "@/modules/config/schemas/configGet.schema.ts";
import { ConfigFileTextService } from "@/modules/config/services/configFileText.service.ts";
import { readConfigPath } from "@/modules/config/utils/configPath.utils.ts";

/** Reads one setting, a section, or the whole config, with defaults filled in. An
 * optional setting that is not set reads as null. */
export class ConfigGetUseCase extends UseCase<
  ConfigGetInput,
  Result<ConfigGetOutput, OperationError>
> {
  private readonly file = this.makeService(ConfigFileTextService);

  async execute(input: ConfigGetInput): Promise<Result<ConfigGetOutput, OperationError>> {
    const table = this.file.parse(await this.file.read());
    const effective = table.ok ? this.file.effective(table.value) : table;
    if (!effective.ok)
      return err({ code: "internal", message: `config.toml: ${effective.error}` });
    if (input.path === undefined) return ok({ path: "", value: effective.value });
    const [section] = input.path.split(".");
    if (readConfigPath(effective.value, section ?? "") === undefined) {
      return err({ code: "not_found", message: `no config section "${section}"` });
    }
    return ok({
      path: input.path,
      value: readConfigPath(effective.value, input.path) ?? null,
    });
  }
}
