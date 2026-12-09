import { afterEach, expect, test } from "bun:test";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";

import { hooks } from "@/cli/registry.wiring.ts";
import { joinAbs, orchPaths } from "@/core/utils/paths.utils.ts";
import { createRegistry } from "@/core/utils/registry.utils.ts";
import { FsAdapter } from "@/gateways/fs/fs.adapter.ts";
import { InstallInputSchema } from "@/modules/install/schemas/install.schema.ts";
import { makeEnvFake } from "@/testing/fakes/env.fake.ts";
import { FAKE_SELF } from "@/testing/fakes/process.fake.ts";
import { makeAppContext } from "@/testing/fixtures/appContext.fixture.ts";
import { createTempDir, type TempDir } from "@/testing/utils/tempDir.utils.ts";

import { InstallUseCase } from "./install.useCase.ts";

const temps: TempDir[] = [];
afterEach(() => {
  for (const temp of temps.splice(0)) temp.remove();
});

/** A real file system in a temp dir that stands in for the home folder: the real
 * `~/.claude/settings.json` and `~/.claude.json` are never touched. */
function setup() {
  const temp = createTempDir("oin");
  temps.push(temp);
  const home = temp.path;
  const ctx = {
    ...makeAppContext(
      { fs: new FsAdapter(), env: makeEnvFake({}, home) },
      createRegistry([], hooks),
    ),
    paths: orchPaths(joinAbs(home, ".orch")),
  };
  const installer = new InstallUseCase(ctx);
  const useCase = {
    execute: (input: Record<string, string | boolean>) =>
      installer.execute(InstallInputSchema.parse(input)),
  };
  return { home, ctx, useCase };
}

const ORIGINAL = `{
    "model": "opus",
    "hooks": { "Stop": [ { "hooks": [ { "type": "command", "command": "other-tool stop" } ] } ] },
    "permissions": { "allow": ["Bash(ls:*)"] }
}`;

test("install then install --remove gives back the exact original bytes", async () => {
  const { home, useCase } = setup();
  const settings = joinAbs(home, "settings.json");
  const mcp = joinAbs(home, "mcp.json");
  writeFileSync(settings, ORIGINAL);

  const installed = await useCase.execute({
    settingsFile: settings,
    mcpFile: mcp,
    launchd: false,
    remove: false,
  });
  const written = JSON.parse(readFileSync(settings, "utf-8"));
  const server = JSON.parse(readFileSync(mcp, "utf-8"));
  const again = await useCase.execute({
    settingsFile: settings,
    mcpFile: mcp,
    launchd: false,
    remove: false,
  });
  const removed = await useCase.execute({ remove: true });

  expect(installed).toEqual({
    ok: true,
    value: {
      action: "installed",
      changes: [
        `${settings} (10 hooks, permission mcp__orch)`,
        `${mcp} (MCP server orch)`,
      ],
    },
  });
  expect(Object.keys(written.hooks)).toHaveLength(10);
  expect(written.hooks.Stop).toEqual([
    { hooks: [{ type: "command", command: "other-tool stop" }] },
    { hooks: [{ type: "command", command: `${FAKE_SELF} hook Stop`, timeout: 5 }] },
  ]);
  expect(written.hooks.PermissionRequest[0].hooks[0].timeout).toBe(3600);
  expect(written.permissions.allow).toEqual(["Bash(ls:*)", "mcp__orch"]);
  expect(written.model).toBe("opus");
  expect(server).toEqual({
    mcpServers: { orch: { type: "stdio", command: FAKE_SELF, args: ["mcp"] } },
  });
  expect(again.ok ? "" : again.error.code).toBe("conflict");
  expect(removed.ok).toBe(true);
  expect(readFileSync(settings, "utf-8")).toBe(ORIGINAL);
  expect(existsSync(mcp)).toBe(false);
  expect(existsSync(joinAbs(home, ".orch", "install.json"))).toBe(false);
});

test("a file changed after install keeps its new entries; only orch's are taken out", async () => {
  const { home, useCase } = setup();
  const file = joinAbs(home, "claude.json");
  writeFileSync(file, '{"theme":"dark"}');

  await useCase.execute({
    settingsFile: file,
    mcpFile: file,
    binary: "/x/my orch",
    launchd: false,
    remove: false,
  });
  const installed = JSON.parse(readFileSync(file, "utf-8"));
  writeFileSync(file, JSON.stringify({ ...installed, theme: "light" }));
  const removed = await useCase.execute({ remove: true });

  expect(installed.hooks.Stop[0].hooks[0].command).toBe("'/x/my orch' hook Stop");
  expect(installed.mcpServers.orch.command).toBe("/x/my orch");
  expect(removed).toMatchObject({
    ok: true,
    value: { changes: [`${file}: changed since install; removed orch's entries only`] },
  });
  expect(JSON.parse(readFileSync(file, "utf-8"))).toEqual({
    theme: "light",
    permissions: { allow: [] },
    mcpServers: {},
  });
});

test("--launchd writes a KeepAlive plist into the given folder and loads nothing", async () => {
  const { home, ctx, useCase } = setup();
  const agents = joinAbs(home, "LaunchAgents");

  const installed = await useCase.execute({
    launchd: true,
    launchdDir: agents,
    remove: false,
  });
  const plist = readFileSync(joinAbs(agents, "dev.orch.orchd.plist"), "utf-8");
  await useCase.execute({ remove: true });

  expect(installed.ok).toBe(true);
  expect(plist).toContain("<key>KeepAlive</key>\n  <true/>");
  expect(plist).toContain(
    `<string>${FAKE_SELF}</string>\n    <string>daemon</string>\n    <string>run</string>`,
  );
  expect(plist).toContain(`<string>${ctx.paths.home}</string>`);
  expect(existsSync(joinAbs(agents, "dev.orch.orchd.plist"))).toBe(false);
});

test("nothing installed, a file that is not JSON, and a relative path are refused", async () => {
  const { home, useCase } = setup();
  const broken = joinAbs(home, "broken.json");
  writeFileSync(broken, "[1, 2");
  mkdirSync(joinAbs(home, ".orch"), { recursive: true });

  const codes = [
    await useCase.execute({ remove: true }),
    await useCase.execute({
      settingsFile: broken,
      mcpFile: broken,
      launchd: false,
      remove: false,
    }),
    await useCase.execute({ settingsFile: "rel.json" }),
  ].map((result) => (result.ok ? "ok" : result.error.code));

  expect(codes).toEqual(["not_found", "invalid_input", "invalid_input"]);
  expect(readFileSync(broken, "utf-8")).toBe("[1, 2");
});
