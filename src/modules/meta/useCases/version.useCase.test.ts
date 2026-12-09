import { expect, test } from "bun:test";

import { makeAppContext } from "@/testing/fixtures/appContext.fixture.ts";

import { VersionUseCase } from "./version.useCase.ts";

test("answers this binary's version and protocol", async () => {
  const result = await new VersionUseCase(makeAppContext()).execute({});
  expect(result).toEqual({ ok: true, value: { version: "0.1.1", protocol: 1 } });
});
