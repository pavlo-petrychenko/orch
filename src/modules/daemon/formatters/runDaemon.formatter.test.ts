import { expect, test } from "bun:test";

import { formatRunDaemon } from "./runDaemon.formatter.ts";

test("prints who stopped the daemon", () => {
  expect(formatRunDaemon({ pid: 7, socketPath: "/s", stoppedBy: "SIGTERM" })).toEqual([
    "orchd (pid 7) stopped by SIGTERM",
  ]);
});
