import { expect, test } from "bun:test";

import { RunDaemonInputSchema, RunDaemonOutputSchema } from "./runDaemon.schema.ts";

test("daemon run takes no arguments and reports what stopped it", () => {
  expect(RunDaemonInputSchema.safeParse({}).success).toBe(true);
  expect(
    RunDaemonOutputSchema.safeParse({ pid: 1, socketPath: "/s", stoppedBy: "SIGTERM" })
      .success,
  ).toBe(true);
  expect(
    RunDaemonOutputSchema.safeParse({ pid: 1, socketPath: "/s", stoppedBy: "SIGKILL" })
      .success,
  ).toBe(false);
});
