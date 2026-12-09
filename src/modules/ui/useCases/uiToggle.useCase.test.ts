import { expect, test } from "bun:test";

import { makeEnvFake } from "@/testing/fakes/env.fake.ts";
import { makeProcFake } from "@/testing/fakes/process.fake.ts";
import { makeAppContext } from "@/testing/fixtures/appContext.fixture.ts";

import { UiToggleUseCase } from "./uiToggle.useCase.ts";

test("toggle opens the orch mod in the Herdr home it was given", async () => {
  const proc = makeProcFake();
  const ctx = makeAppContext({ proc, env: makeEnvFake({ HERDR_APP_HOME: "/x/hh" }) });

  const result = await new UiToggleUseCase(ctx).execute({ herdrHome: null });

  expect(result).toEqual({ ok: true, value: { herdrHome: "/x/hh" } });
  expect(proc.calls[0]).toMatchObject({
    command: "herdr-app",
    args: ["do", "mod.open", '{"name":"orch"}'],
    options: { env: { HERDR_APP_HOME: "/x/hh" } },
  });
});

test("a Herdr that does not answer is unavailable, with its reason", async () => {
  const proc = makeProcFake();
  proc.enqueue({ stdout: "", stderr: "no app running\n", exitCode: 1 });
  const ctx = makeAppContext({ proc });

  const result = await new UiToggleUseCase(ctx).execute({ herdrHome: "/h" });

  expect(result).toEqual({
    ok: false,
    error: {
      code: "unavailable",
      message: "herdr-app do mod.open failed: no app running",
    },
  });
});

test("a relative Herdr home is refused before anything runs", async () => {
  const proc = makeProcFake();

  const result = await new UiToggleUseCase(makeAppContext({ proc })).execute({
    herdrHome: "rel",
  });

  expect(result.ok).toBe(false);
  expect(proc.calls).toEqual([]);
});
