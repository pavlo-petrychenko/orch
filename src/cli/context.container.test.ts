import { afterEach, describe, expect, test } from "bun:test";

import { joinAbs } from "@/core/utils/paths.utils.ts";
import { FsAdapter } from "@/gateways/fs/fs.adapter.ts";
import { makeEnvFake } from "@/testing/fakes/env.fake.ts";
import { createTempDir, type TempDir } from "@/testing/utils/tempDir.utils.ts";

import { buildContext } from "./context.container.ts";

let tempDir: TempDir | null = null;

afterEach(() => {
  tempDir?.remove();
  tempDir = null;
});

function setup(config: string | null) {
  tempDir = createTempDir("orch-ctx");
  const fs = new FsAdapter();
  const ready =
    config === null
      ? Promise.resolve()
      : fs.writeFile(joinAbs(tempDir.path, "config.toml"), config);
  const env = makeEnvFake({ ORCH_HOME: tempDir.path });
  return { env, fs, ready, root: tempDir.path };
}

describe("buildContext", () => {
  test("ORCH_HOME decides where everything lives, never the real home", async () => {
    const { env, fs, root } = setup(null);

    const built = await buildContext(env, fs, "strict");

    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.value.paths.home).toBe(root);
    expect(built.value.paths.socket).toBe(joinAbs(root, "orch.sock"));
    expect(built.value.registry.operations.map((operation) => operation.name)).toContain(
      "meta.ping",
    );
  });

  test("without ORCH_HOME the home is <home>/.orch", async () => {
    const built = await buildContext(makeEnvFake(), new FsAdapter(), "strict");

    expect(built.ok ? built.value.paths.home : "").toBe("/home/test/.orch");
  });

  test("a relative ORCH_HOME is an error", async () => {
    const built = await buildContext(
      makeEnvFake({ ORCH_HOME: "rel" }),
      new FsAdapter(),
      "strict",
    );

    expect(built.ok ? "" : built.error).toContain("ORCH_HOME must be an absolute path");
  });

  test("a bad config stops a command but not a hook", async () => {
    const { env, fs, ready } = setup('[log]\nlevel = "loud"\n');
    await ready;

    const strict = await buildContext(env, fs, "strict");
    const lenient = await buildContext(env, fs, "lenient");

    expect(strict.ok).toBe(false);
    expect(lenient.ok ? lenient.value.config.log.level : "").toBe("info");
  });

  test("the config file's values reach the context", async () => {
    const { env, fs, ready } = setup("[hook]\nsocket_timeout_ms = 42\n");
    await ready;

    const built = await buildContext(env, fs, "strict");

    expect(built.ok ? built.value.config.hook.socketTimeoutMs : 0).toBe(42);
  });
});
