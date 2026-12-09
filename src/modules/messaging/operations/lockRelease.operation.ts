import { CALLER_SCOPES } from "@/core/constants/protocol.constants.ts";
import { Operation } from "@/core/decorators/operation.decorator.ts";
import {
  formatLockRelease,
  lockReleaseArgs,
} from "@/modules/messaging/formatters/lockCommands.formatter.ts";
import {
  LockReleaseInputSchema,
  LockReleaseOutputSchema,
} from "@/modules/messaging/schemas/lock.schema.ts";
import { LockReleaseUseCase } from "@/modules/messaging/useCases/lockRelease.useCase.ts";

@Operation({
  name: "messaging.lock_release",
  summary: "give a lock back, or leave the line for it",
  surfaces: ["cli", "rpc", "mcp"],
  scopes: CALLER_SCOPES,
  input: LockReleaseInputSchema,
  output: LockReleaseOutputSchema,
  Handler: LockReleaseUseCase,
  cli: {
    path: ["lock", "release"],
    usage: "lock release <name>",
    flags: [],
    hidden: false,
    mapArgs: lockReleaseArgs,
    render: formatLockRelease,
  },
  mcp: {
    toolName: "orch_lock_release",
    description:
      "Give back the lock `name` you hold: the next agent in line gets it at once. If you only wait in line and no longer need it, this takes you out of the line. Release as soon as the shared work is done, not at the end of the task.",
  },
})
export class LockReleaseOperation {}
