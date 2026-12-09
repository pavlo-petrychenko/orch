import type { JsonValue } from "@/core/types/json.typedefs.ts";

/** A PreToolUse answer that refuses the call; Claude shows the reason to the model. */
export function denyTool(reason: string): JsonValue {
  return {
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: reason,
    },
  };
}

/** A Stop answer that keeps the session going with `reason` as its next input. */
export function blockStop(reason: string): JsonValue {
  return { decision: "block", reason };
}

/** A PermissionRequest answer that lets the call run. `updatedPermissions` makes it
 * "allow always": Claude Code stores the rules it had suggested. */
export function allowPermission(updatedPermissions: readonly JsonValue[]): JsonValue {
  return {
    hookSpecificOutput: {
      hookEventName: "PermissionRequest",
      decision:
        updatedPermissions.length === 0
          ? { behavior: "allow" }
          : { behavior: "allow", updatedPermissions: [...updatedPermissions] },
    },
  };
}

/** A PermissionRequest answer that refuses the call; Claude shows `message` to the model. */
export function denyPermission(message: string): JsonValue {
  return {
    hookSpecificOutput: {
      hookEventName: "PermissionRequest",
      decision: { behavior: "deny", message },
    },
  };
}
