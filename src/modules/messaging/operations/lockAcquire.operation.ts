import { CALLER_SCOPES } from "@/core/constants/protocol.constants.ts";
import { Operation } from "@/core/decorators/operation.decorator.ts";
import {
  formatLockAcquire,
  lockAcquireArgs,
} from "@/modules/messaging/formatters/lockCommands.formatter.ts";
import {
  LockAcquireInputSchema,
  LockAcquireOutputSchema,
} from "@/modules/messaging/schemas/lock.schema.ts";
import { LockAcquireUseCase } from "@/modules/messaging/useCases/lockAcquire.useCase.ts";

@Operation({
  name: "messaging.lock_acquire",
  summary: "take a named lock on a shared resource, or wait in line for it",
  surfaces: ["cli", "rpc", "mcp"],
  scopes: CALLER_SCOPES,
  input: LockAcquireInputSchema,
  output: LockAcquireOutputSchema,
  Handler: LockAcquireUseCase,
  cli: {
    path: ["lock", "acquire"],
    usage: 'lock acquire <name> --reason "<why>" --ttl <30m>',
    flags: [
      { name: "--reason", takesValue: true },
      { name: "--ttl", takesValue: true },
    ],
    hidden: false,
    mapArgs: lockAcquireArgs,
    render: formatLockAcquire,
  },
  mcp: {
    toolName: "orch_lock_acquire",
    description:
      'Take the lock `name` (for example "prod" or "deploy-stage") before you touch a resource that other agents of your orchestrator share: a deploy, the shared database, a PR stack. Give a `reason` and a `ttl` (how long you need it at most, like 30m; the limit is in the result when you ask for too much). Free: status "granted", it is yours. Held by someone else: status "queued": do not poll, end your turn or do other work; orch types a message to you when it is yours and wakes your orchestrator if that takes too long. When your time is up the lock is taken back and the next in line gets it. Give it back with orch_lock_release as soon as you are done.',
  },
})
export class LockAcquireOperation {}
