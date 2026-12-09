import { UseCase } from "@/core/base/useCase.base.ts";
import { PROTOCOL_VERSION } from "@/core/constants/protocol.constants.ts";
import { ORCH_VERSION } from "@/core/constants/version.constants.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import type { HelloInput, HelloOutput } from "@/modules/daemon/schemas/hello.schema.ts";

/** The handshake. A client that speaks another protocol is told so up front, instead
 * of failing later on a field that moved. */
export class HelloUseCase extends UseCase<
  HelloInput,
  Result<HelloOutput, OperationError>
> {
  async execute(input: HelloInput): Promise<Result<HelloOutput, OperationError>> {
    if (input.protocol !== PROTOCOL_VERSION) {
      return {
        ok: false,
        error: {
          code: "protocol_mismatch",
          message: `client speaks protocol ${input.protocol}, daemon speaks ${PROTOCOL_VERSION}; restart the daemon or reinstall orch so both are the same build`,
        },
      };
    }
    this.gateways.logger.debug(
      `hello from ${input.client} ${input.version} scope=${input.scope} terminal=${input.terminalId ?? "none"}`,
    );
    return {
      ok: true,
      value: {
        protocol: PROTOCOL_VERSION,
        daemonVersion: ORCH_VERSION,
        pid: this.gateways.proc.currentPid(),
      },
    };
  }
}
