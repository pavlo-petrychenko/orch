import { expect, test } from "bun:test";

import type { Message } from "@/modules/journal/entities/message.entity.ts";

import {
  lockExpiredText,
  lockGrantedText,
  messageDeliveryText,
  messageTitle,
  oneLine,
  relayWake,
  toOrchestratorWake,
} from "./messageText.utils.ts";

const MESSAGE: Message = {
  id: "ms-1",
  orchestratorId: "o1",
  kind: "message",
  route: "direct",
  fromAgentId: "a1",
  fromName: "lane",
  toAgentId: "a2",
  toName: "api",
  text: "first\n\n  second",
  createdAt: 0,
  deliveredAt: null,
  via: null,
};

test("a message is delivered wrapped in orch's tag with its sender, on one line", () => {
  expect(messageDeliveryText(MESSAGE, "/opt/orch/bin/orch")).toBe(
    '<orch from="lane">first second</orch>',
  );
});

test("a notice is delivered as orch's own line, with no tag", () => {
  expect(
    messageDeliveryText(
      { ...MESSAGE, kind: "notice", fromName: "orch", text: "orch: a\nb" },
      "/opt/orch/bin/orch",
    ),
  ).toBe("orch: a b");
});

test("the orchestrator hears a relay request and a message to itself in different words", () => {
  expect(relayWake("lane", "api", "ping\nme")).toBe("lane asks to tell api: ping me");
  expect(toOrchestratorWake("lane", "build   red")).toBe("lane writes: build red");
});

test("Activity reads from -> to: text", () => {
  expect(messageTitle("lane", "api", "ping")).toBe("lane → api: ping");
  expect(oneLine("  a \n b  ")).toBe("a b");
});

test("a granted lock says how long, until when, and how to give it back; an expired one says what to do", () => {
  const granted = lockGrantedText(
    "prod",
    "deploy the API",
    Date.UTC(2026, 11, 7, 15, 30),
    1_800_000,
  );
  const withoutReason = lockGrantedText(
    "prod",
    "",
    Date.UTC(2026, 11, 7, 15, 30),
    1_800_000,
  );

  expect(granted).toBe(
    'orch: lock "prod" is yours now (deploy the API), for 30m until 2026-12-07T15:30Z. Do the work, then give it back by calling orch_lock_release {"name": "prod"}, or run in Bash: {orch} lock release prod',
  );
  expect(withoutReason).toContain('lock "prod" is yours now, for 30m');
  expect(lockExpiredText("prod", 1_800_000)).toBe(
    'orch: your lock "prod" ran out after 30m and was taken back. Stop using what it guards. If you still need it, ask again by calling orch_lock_acquire, or run in Bash: {orch} lock acquire prod --reason "<why>" --ttl 30m',
  );
});

test("a notice names orch's command by path where the reducer left the token; a message is never rewritten", () => {
  const notice = lockGrantedText("prod", "", 0, 60_000);
  const delivered = messageDeliveryText(
    { ...MESSAGE, kind: "notice", fromName: "orch", text: notice },
    "'/My Tools/orch'",
  );

  expect(delivered).toContain("or run in Bash: '/My Tools/orch' lock release prod");
  expect(delivered).not.toContain("{orch}");
  expect(messageDeliveryText({ ...MESSAGE, text: "use {orch} here" }, "/opt/orch")).toBe(
    '<orch from="lane">use {orch} here</orch>',
  );
});
