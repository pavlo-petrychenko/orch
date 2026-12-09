import { expect, test } from "bun:test";

import { PROTOCOL_VERSION } from "@/core/constants/protocol.constants.ts";
import { FAKE_PID } from "@/testing/fakes/process.fake.ts";
import { makeAppContext } from "@/testing/fixtures/appContext.fixture.ts";

import { HelloUseCase } from "./hello.useCase.ts";

const HELLO = {
  protocol: PROTOCOL_VERSION,
  client: "cli",
  scope: "person",
  terminalId: null,
  version: "0.1.0",
} as const;

test("a client on the same protocol gets the daemon's identity", async () => {
  const result = await new HelloUseCase(makeAppContext()).execute(HELLO);

  expect(result).toEqual({
    ok: true,
    value: { protocol: PROTOCOL_VERSION, daemonVersion: "0.1.0", pid: FAKE_PID },
  });
});

test("a client on another protocol is refused with both numbers", async () => {
  const result = await new HelloUseCase(makeAppContext()).execute({
    ...HELLO,
    protocol: 99,
  });

  expect(result.ok).toBe(false);
  if (result.ok) return;
  expect(result.error.code).toBe("protocol_mismatch");
  expect(result.error.message).toContain("protocol 99");
  expect(result.error.message).toContain(`daemon speaks ${PROTOCOL_VERSION}`);
});
