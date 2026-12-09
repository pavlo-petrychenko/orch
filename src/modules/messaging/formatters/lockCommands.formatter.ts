import type { ArgsError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { flagValue } from "@/core/utils/args.utils.ts";
import type {
  LockAcquireInput,
  LockAcquireOutput,
  LockReleaseInput,
  LockReleaseOutput,
} from "@/modules/messaging/schemas/lock.schema.ts";

const ACQUIRE_USAGE = 'usage: orch lock acquire <name> --reason "<why>" --ttl <30m>';

/** `lock acquire <name> --reason "<why>" --ttl <30m>`. */
export function lockAcquireArgs(
  tokens: readonly string[],
): Result<LockAcquireInput, ArgsError> {
  const reason = flagValue(tokens, "--reason");
  const ttl = flagValue(tokens, "--ttl");
  const name = tokens.find(
    (token) => !token.startsWith("--") && token !== reason && token !== ttl,
  );
  if (name === undefined || reason === null || ttl === null) {
    return { ok: false, error: { message: ACQUIRE_USAGE } };
  }
  return { ok: true, value: { name, reason, ttl } };
}

/** `lock release <name>`. */
export function lockReleaseArgs(
  tokens: readonly string[],
): Result<LockReleaseInput, ArgsError> {
  const [name, extra] = tokens;
  if (name === undefined || extra !== undefined) {
    return { ok: false, error: { message: "usage: orch lock release <name>" } };
  }
  return { ok: true, value: { name } };
}

export function formatLockAcquire(output: LockAcquireOutput): readonly string[] {
  return [`${output.status}: ${output.message}`];
}

export function formatLockRelease(output: LockReleaseOutput): readonly string[] {
  return [output.message];
}
