import { expect, test } from "bun:test";

import { joinAbs } from "@/core/utils/paths.utils.ts";
import { makeEnvFake } from "@/testing/fakes/env.fake.ts";
import { makeFsFake } from "@/testing/fakes/fs.fake.ts";
import { makeStdioFake } from "@/testing/fakes/stdio.fake.ts";
import { createTempDir } from "@/testing/utils/tempDir.utils.ts";

import { buildHookRuntime } from "./hook.container.ts";

test("a hook runtime is built from the orch home; a relative ORCH_HOME is refused on stderr", async () => {
  const temp = createTempDir("ohk");
  try {
    const fs = makeFsFake();
    const stdio = makeStdioFake();
    await fs.writeFile(joinAbs(temp.path, "config.toml"), "not = = toml");

    const built = await buildHookRuntime(
      makeEnvFake({ ORCH_HOME: temp.path }),
      fs,
      stdio,
    );
    const refused = await buildHookRuntime(
      makeEnvFake({ ORCH_HOME: "relative" }),
      fs,
      stdio,
    );

    expect(built).not.toBeNull();
    expect(refused).toBeNull();
    expect(stdio.stderr.join("\n")).toContain("orch:");
  } finally {
    temp.remove();
  }
});
