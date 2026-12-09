import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { EventAskReplyOperation } from "./eventAskReply.operation.ts";

test("events.ask_reply is declared once and builds into a registry", () => {
  const [descriptor] = createRegistry([EventAskReplyOperation], []).operations;

  expect(descriptor?.name).toBe("events.ask_reply");
  expect(descriptor?.surfaces).toEqual(["cli", "rpc", "mcp"]);
  expect(descriptor?.mcp?.toolName).toBe("orch_event_ask_reply");
});

test("ask-reply is also a CLI command, so a session with no orch tools can reply", () => {
  const [descriptor] = createRegistry([EventAskReplyOperation], []).operations;

  expect(descriptor?.cli?.path).toEqual(["ask-reply"]);
  expect(descriptor?.cli?.parseArgs(["ev-3", "use", "sqlite"])).toEqual({
    ok: true,
    value: { id: "ev-3", text: "use sqlite" },
  });
});
