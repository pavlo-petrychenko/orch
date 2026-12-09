import { z } from "zod";

import { JsonValueSchema } from "@/core/schemas/json.schema.ts";

/** Claude Code's hook payloads, from payloads recorded in a real session. Only the
 * fields orch reads are named; Claude adds fields freely, so the rest pass through. */
const common = {
  session_id: z.string().min(1).optional(),
  transcript_path: z.string().min(1).optional(),
  cwd: z.string().optional(),
};

export const SessionPayloadSchema = z.looseObject({
  ...common,
  source: z.string().optional(),
  reason: z.string().optional(),
});

export const PromptPayloadSchema = z.looseObject({ ...common, prompt: z.string() });

/** `PreToolUse`, `PostToolUse` and `PermissionRequest` (which has no `tool_use_id`). */
export const ToolPayloadSchema = z.looseObject({
  ...common,
  tool_name: z.string().min(1),
  tool_input: JsonValueSchema.optional(),
  tool_use_id: z.string().optional(),
  /** `PostToolUse` only: what the tool returned. */
  tool_response: JsonValueSchema.optional(),
  /** What "allow always" would add as a rule; only `PermissionRequest` carries it. */
  permission_suggestions: z.array(JsonValueSchema).optional(),
});

/** What `AskUserQuestion` returns once a person answered: one entry per question. A
 * call that was declined or interrupted has none. */
export const AskResponseSchema = z.looseObject({
  answers: z.record(z.string(), z.unknown()),
});

export const NotificationPayloadSchema = z.looseObject({
  ...common,
  notification_type: z.string().optional(),
  message: z.string().optional(),
});

export const StopPayloadSchema = z.looseObject({
  ...common,
  stop_hook_active: z.boolean().optional(),
  background_tasks: z.array(JsonValueSchema).optional(),
  last_assistant_message: z.string().optional(),
});

export const SubagentPayloadSchema = z.looseObject({
  ...common,
  agent_id: z.string().optional(),
  agent_type: z.string().optional(),
});

export type SessionPayload = z.infer<typeof SessionPayloadSchema>;
export type ToolPayload = z.infer<typeof ToolPayloadSchema>;
