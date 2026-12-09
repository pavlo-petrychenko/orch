import { expect, test } from "bun:test";

import {
  NotificationPayloadSchema,
  PromptPayloadSchema,
  StopPayloadSchema,
  ToolPayloadSchema,
} from "./hookPayload.schema.ts";

test("recorded payload shapes parse, and fields orch does not read pass through", () => {
  const tool = ToolPayloadSchema.parse({
    session_id: "s",
    tool_name: "Bash",
    tool_input: { command: "ls" },
    permission_suggestions: [],
  });
  expect(tool.tool_name).toBe("Bash");
  expect(tool["permission_suggestions"]).toEqual([]);
  expect(
    StopPayloadSchema.parse({ stop_hook_active: true, background_tasks: [{}] })
      .background_tasks,
  ).toHaveLength(1);
  expect(
    NotificationPayloadSchema.parse({ notification_type: "permission_prompt" })
      .notification_type,
  ).toBe("permission_prompt");
  expect(PromptPayloadSchema.safeParse({}).success).toBe(false);
  expect(ToolPayloadSchema.safeParse({ tool_name: "" }).success).toBe(false);
});
