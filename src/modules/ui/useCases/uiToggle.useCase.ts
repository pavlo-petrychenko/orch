import { UseCase } from "@/core/base/useCase.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { err, ok } from "@/core/utils/result.utils.ts";
import {
  HERDR_APP_BIN,
  HERDR_CALL_TIMEOUT_MS,
  HERDR_HOME_ENV,
  TOGGLE_ARGS,
  TOGGLE_COMMAND,
} from "@/modules/ui/constants/ui.constants.ts";
import type {
  UiToggleInput,
  UiToggleOutput,
} from "@/modules/ui/schemas/uiToggle.schema.ts";
import { herdrHomeOf } from "@/modules/ui/utils/herdrHome.utils.ts";

/** `orch ui toggle`: the same as the installed key. The `orch` mod does the switch,
 * because only it can read which layout is shown and remember it. */
export class UiToggleUseCase extends UseCase<
  UiToggleInput,
  Result<UiToggleOutput, OperationError>
> {
  async execute(input: UiToggleInput): Promise<Result<UiToggleOutput, OperationError>> {
    const { env, proc } = this.gateways;
    const herdrHome = herdrHomeOf(input.herdrHome, env.get, env.home());
    if (herdrHome === null) {
      return err({
        code: "invalid_input",
        message: "--herdr-home must be an absolute path",
      });
    }
    const run = await proc
      .run(HERDR_APP_BIN, ["do", TOGGLE_COMMAND, TOGGLE_ARGS], {
        timeoutMs: HERDR_CALL_TIMEOUT_MS,
        env: { [HERDR_HOME_ENV]: herdrHome },
      })
      .catch((error: Error) => ({ exitCode: -1, stdout: "", stderr: error.message }));
    if (run.exitCode !== 0) {
      return err({
        code: "unavailable",
        message: `herdr-app do ${TOGGLE_COMMAND} failed: ${run.stderr.trim() || `exit ${run.exitCode}`}`,
      });
    }
    return ok({ herdrHome });
  }
}
