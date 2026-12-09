import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";
import { makeAppContext } from "@/testing/fixtures/appContext.fixture.ts";

import { HelpOperation } from "./help.operation.ts";
import { PingOperation } from "./ping.operation.ts";

test("help prints the commands of the registry it runs in", async () => {
  const registry = createRegistry([HelpOperation, PingOperation], []);
  const descriptor = registry.operations.find(
    (operation) => operation.name === "meta.help",
  );

  const result = await registry.invokeOperation(makeAppContext({}, registry), {
    name: "meta.help",
    input: {},
    caller: "person",
    surface: "cli",
  });

  expect(result.ok).toBe(true);
  if (!result.ok || descriptor?.cli == null) return;
  const rendered = descriptor.cli.render(result.value);
  expect(rendered.ok ? rendered.value.join("\n") : "").toContain("ping");
});
