import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";
import { HelpOperation } from "@/modules/meta/operations/help.operation.ts";
import { PingOperation } from "@/modules/meta/operations/ping.operation.ts";
import { VersionOperation } from "@/modules/meta/operations/version.operation.ts";
import { makeAppContext } from "@/testing/fixtures/appContext.fixture.ts";

import { HelpUseCase } from "./help.useCase.ts";

test("lists the CLI commands and MCP tools of the registry, sorted", async () => {
  const registry = createRegistry([VersionOperation, PingOperation, HelpOperation], []);
  const useCase = new HelpUseCase(makeAppContext({}, registry));

  const result = await useCase.execute({});

  expect(result.ok).toBe(true);
  if (!result.ok) return;
  expect(result.value.commands.map((command) => command.usage)).toEqual([
    "help",
    "ping",
    "version",
  ]);
  expect(result.value.mcpTools.map((tool) => tool.name)).toEqual(["orch_ping"]);
  expect(result.value.transports.map((entry) => entry.usage)).toEqual([
    "mcp",
    "hook <event>",
  ]);
});

test("an empty registry still prints the entry points", async () => {
  const result = await new HelpUseCase(makeAppContext()).execute({});

  expect(result.ok ? result.value.commands : null).toEqual([]);
  expect(result.ok ? result.value.transports.length : 0).toBe(2);
});
