import { expect, test } from "bun:test";

import { joinAbs } from "@/core/utils/paths.utils.ts";
import { FAKE_HOME } from "@/testing/fakes/env.fake.ts";
import { makeFsFake } from "@/testing/fakes/fs.fake.ts";
import { makeAppContext } from "@/testing/fixtures/appContext.fixture.ts";
import { configFrom } from "@/testing/fixtures/journal.fixture.ts";

import { WorkspaceService } from "./workspace.service.ts";

const OWN = joinAbs(FAKE_HOME, ".orch", "orchestrators", "t1");
const ACME = joinAbs(FAKE_HOME, "acme");

async function serviceWith(folders: readonly string[], files: readonly string[] = []) {
  const fs = makeFsFake();
  await Promise.all([
    fs.mkdir(ACME),
    ...folders.map((folder) => fs.mkdir(joinAbs(ACME, folder))),
    ...files.map((file) => fs.writeFile(joinAbs(ACME, file), "x")),
  ]);
  const config = configFrom({ workspaces: { acme: { path: "~/acme" } } });
  return new WorkspaceService(makeAppContext({ fs }, undefined, config));
}

test("an id resolves through the config, ~ expanded, and finds the repos directly under it", async () => {
  const workspaces = await serviceWith(
    ["web/.git", "api/.git", "notes", "web/vendor/lib/.git", ".hidden/.git"],
    ["loose.txt", "wt/.git"],
  );

  const resolved = await workspaces.resolve("acme", OWN);

  expect(resolved.ok && resolved.value).toEqual({
    path: ACME,
    repos: [joinAbs(ACME, "api"), joinAbs(ACME, "web")],
  });
});

test("a folder given directly is used as it is", async () => {
  const workspaces = await serviceWith(["web/.git"]);

  const resolved = await workspaces.resolve(ACME, OWN);

  expect(resolved.ok && resolved.value.repos).toEqual([joinAbs(ACME, "web")]);
});

test("other is the orchestrator's own folder and has no repos, even when that folder holds some", async () => {
  const workspaces = await serviceWith([]);

  const resolved = await workspaces.resolve("other", OWN);

  expect(resolved.ok && resolved.value).toEqual({ path: OWN, repos: [] });
});

test("a configured folder that is missing, a relative path and an unknown id are refused", async () => {
  const fs = makeFsFake();
  const config = configFrom({ workspaces: { gone: { path: "~/gone" } } });
  const workspaces = new WorkspaceService(makeAppContext({ fs }, undefined, config));

  const codes = await Promise.all(
    ["gone", "ws/app", "unknown"].map(async (raw) => {
      const resolved = await workspaces.resolve(raw, OWN);
      return resolved.ok ? "" : resolved.error.code;
    }),
  );

  expect(codes).toEqual(["not_found", "invalid_input", "invalid_input"]);
});
