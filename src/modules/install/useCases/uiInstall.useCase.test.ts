import { afterEach, expect, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readlinkSync,
  writeFileSync,
} from "node:fs";

import { joinAbs, orchPaths } from "@/core/utils/paths.utils.ts";
import { FsAdapter } from "@/gateways/fs/fs.adapter.ts";
import { UiInstallInputSchema } from "@/modules/install/schemas/uiInstall.schema.ts";
import { makeEnvFake } from "@/testing/fakes/env.fake.ts";
import { FAKE_SELF, makeProcFake } from "@/testing/fakes/process.fake.ts";
import { makeAppContext } from "@/testing/fixtures/appContext.fixture.ts";
import { createTempDir, type TempDir } from "@/testing/utils/tempDir.utils.ts";

import { UiInstallUseCase } from "./uiInstall.useCase.ts";

const temps: TempDir[] = [];
afterEach(() => {
  for (const temp of temps.splice(0)) temp.remove();
});

const PAVLO_KEYS = `{ "global": { "cmd-q": "app.quit" }, "layout:main-flat": { "cmd-w": "viewbar.close" } }`;

/** A temp Herdr home with the user's own keys, mod and layout, and a temp ORCH_HOME. */
function setup(keys: string | null = PAVLO_KEYS) {
  const temp = createTempDir("oui");
  temps.push(temp);
  const herdr = joinAbs(temp.path, "herdr");
  mkdirSync(joinAbs(herdr, "mods/other"), { recursive: true });
  mkdirSync(joinAbs(herdr, "layouts"), { recursive: true });
  writeFileSync(joinAbs(herdr, "mods/other/main.js"), "mine");
  writeFileSync(joinAbs(herdr, "layouts/main-flat.json"), "{}");
  if (keys !== null) writeFileSync(joinAbs(herdr, "keys.json"), keys);
  const proc = makeProcFake();
  const ctx = {
    ...makeAppContext({ fs: new FsAdapter(), proc, env: makeEnvFake({}, temp.path) }),
    paths: orchPaths(joinAbs(temp.path, "orch")),
  };
  const useCase = new UiInstallUseCase(ctx);
  const run = (input: Record<string, string | boolean>) =>
    useCase.execute(UiInstallInputSchema.parse({ herdrHome: herdr, ...input }));
  const read = (path: string) => readFileSync(joinAbs(herdr, path), "utf-8");
  return { herdr, ctx, proc, run, read };
}

test("install copies the mod and layout, links the images, adds the keys and checks the mod", async () => {
  const { herdr, ctx, proc, run, read } = setup();
  proc.enqueue({ stdout: "Check passed: mods/orch\n", stderr: "", exitCode: 0 });

  const out = await run({});

  expect(out.ok).toBe(true);
  expect(JSON.parse(read("mods/orch/install.json"))).toEqual({
    orch: [FAKE_SELF],
    orchHome: String(ctx.paths.home),
  });
  expect(read("layouts/orch.json")).toContain('"main-stack"');
  expect(readlinkSync(joinAbs(herdr, "data/orch-img"))).toBe(String(ctx.paths.images));
  expect(JSON.parse(read("keys.json"))).toMatchObject({
    global: { "cmd-q": "app.quit", "cmd-shift-o": "mod.open:orch" },
    "layout:orch": { "cmd-e": "orch.triage" },
  });
  expect(proc.calls[0]).toMatchObject({
    command: "herdr-app",
    args: ["check", `${herdr}/mods/orch`],
    options: { env: { HERDR_APP_HOME: herdr } },
  });
  expect(out.ok && out.value.changes.at(-1)).toBe(
    "herdr-app check: Check passed: mods/orch",
  );
});

test("remove takes out exactly what install wrote and gives back the user's keys byte for byte", async () => {
  const { herdr, ctx, run, read } = setup();
  await run({});

  const out = await run({ remove: true });

  expect(out.ok).toBe(true);
  expect(existsSync(joinAbs(herdr, "mods/orch"))).toBe(false);
  expect(existsSync(joinAbs(herdr, "layouts/orch.json"))).toBe(false);
  expect(existsSync(joinAbs(herdr, "data/orch-img"))).toBe(false);
  expect(read("keys.json")).toBe(PAVLO_KEYS);
  expect(read("mods/other/main.js")).toBe("mine");
  expect(read("layouts/main-flat.json")).toBe("{}");
  expect(existsSync(joinAbs(ctx.paths.home, "ui-install.json"))).toBe(false);
  expect(await run({ remove: true })).toMatchObject({
    ok: false,
    error: { code: "not_found" },
  });
});

test("with no keys file, install makes one and remove deletes it again", async () => {
  const { herdr, run } = setup(null);
  await run({});

  await run({ remove: true });

  expect(existsSync(joinAbs(herdr, "keys.json"))).toBe(false);
});

test("what the user changed after install stays: an edited file and their own new key", async () => {
  const { herdr, run, read } = setup();
  await run({});
  writeFileSync(joinAbs(herdr, "layouts/orch.json"), '{ "mine": true }');
  const keys = JSON.parse(read("keys.json"));
  writeFileSync(
    joinAbs(herdr, "keys.json"),
    JSON.stringify({ ...keys, terminal: { "cmd-k": "terminal.clear" } }),
  );

  const out = await run({ remove: true });

  expect(read("layouts/orch.json")).toBe('{ "mine": true }');
  expect(JSON.parse(read("keys.json"))).toEqual({
    global: { "cmd-q": "app.quit" },
    "layout:main-flat": { "cmd-w": "viewbar.close" },
    terminal: { "cmd-k": "terminal.clear" },
  });
  expect(out.ok && out.value.changes).toContain(
    `${herdr}/layouts/orch.json: changed since install, left as it is`,
  );
});

test("a name or key that is not orch's is refused before anything is written", async () => {
  const taken = setup(`{ "global": { "cmd-shift-o": "pane.split:right" } }`);
  const clash = await taken.run({});
  const folder = setup();
  mkdirSync(joinAbs(folder.herdr, "mods/orch"));
  const exists = await folder.run({});

  expect(clash).toMatchObject({ ok: false, error: { code: "conflict" } });
  expect(existsSync(joinAbs(taken.herdr, "mods/orch"))).toBe(false);
  expect(exists).toMatchObject({ ok: false, error: { code: "conflict" } });
  expect(folder.read("keys.json")).toBe(PAVLO_KEYS);
});

test("a second install asks for --remove first; a relative home is refused", async () => {
  const { run } = setup();
  await run({});

  expect(await run({})).toMatchObject({ ok: false, error: { code: "conflict" } });
  expect(await run({ remove: true, herdrHome: "rel" })).toMatchObject({ ok: true });
  expect(await run({ herdrHome: "rel" })).toMatchObject({
    ok: false,
    error: { code: "invalid_input" },
  });
});

test("a failed check is reported, not hidden", async () => {
  const { proc, run } = setup();
  proc.enqueue({
    stdout: "",
    stderr: "Unexpected token\ncheck failed: x\n",
    exitCode: 1,
  });

  const out = await run({});

  expect(out.ok && out.value.changes.at(-1)).toBe(
    "herdr-app check FAILED (1): check failed: x",
  );
});
