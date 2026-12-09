import { UseCase } from "@/core/base/useCase.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { err, ok } from "@/core/utils/result.utils.ts";
import type {
  ConfigSetInput,
  ConfigSetOutput,
} from "@/modules/config/schemas/configSet.schema.ts";
import { ConfigFileTextService } from "@/modules/config/services/configFileText.service.ts";
import {
  parseConfigPath,
  readConfigPath,
  writeConfigPath,
} from "@/modules/config/utils/configPath.utils.ts";
import { setTomlKey } from "@/modules/config/utils/tomlEdit.utils.ts";

/** Changes one setting. The whole config is validated with the new value before
 * anything is written; the file is edited line by line so its comments stay, written
 * atomically, and then reloaded, so the daemon uses the value from its next step. */
export class ConfigSetUseCase extends UseCase<
  ConfigSetInput,
  Result<ConfigSetOutput, OperationError>
> {
  private readonly file = this.makeService(ConfigFileTextService);

  async execute(input: ConfigSetInput): Promise<Result<ConfigSetOutput, OperationError>> {
    const path = parseConfigPath(input.path);
    if (!path.ok) return err({ code: "invalid_input", message: path.error });
    const text = await this.file.read();
    const table = this.file.parse(text);
    if (!table.ok)
      return err({ code: "internal", message: `config.toml: ${table.error}` });
    const before = this.file.effective(table.value);
    const after = this.file.effective(
      writeConfigPath(table.value, path.value, input.value),
    );
    if (!after.ok) return err({ code: "invalid_input", message: after.error });

    const edited = setTomlKey(text, path.value.section, path.value.key, input.value);
    const reparsed = this.file.parse(edited);
    const survived =
      reparsed.ok &&
      JSON.stringify(this.file.effective(reparsed.value)) === JSON.stringify(after);
    if (!survived) {
      return err({
        code: "conflict",
        message: `could not edit ${input.path} in place; edit config.toml by hand`,
      });
    }
    await this.file.write(edited);
    const reloaded = await this.ctx.reloadConfig();
    if (!reloaded.ok) return err({ code: "internal", message: reloaded.error });
    this.gateways.logger.info(
      `config: ${input.path} set to ${JSON.stringify(input.value)}`,
    );
    return ok({
      path: input.path,
      value: readConfigPath(after.value, input.path) ?? null,
      previous: before.ok ? (readConfigPath(before.value, input.path) ?? null) : null,
    });
  }
}
