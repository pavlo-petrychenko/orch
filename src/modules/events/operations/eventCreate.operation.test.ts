import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";
import { CREATABLE_KINDS } from "@/modules/events/constants/events.constants.ts";
import { requiredText } from "@/modules/events/utils/blockRules.utils.ts";

import { EventCreateOperation } from "./eventCreate.operation.ts";

test("events.create is an MCP tool whose description lists each kind's required blocks", () => {
  const [descriptor] = createRegistry([EventCreateOperation], []).operations;

  expect(descriptor?.name).toBe("events.create");
  expect(descriptor?.surfaces).toEqual(["rpc", "mcp"]);
  expect(descriptor?.mcp?.toolName).toBe("orch_event_create");
  for (const kind of CREATABLE_KINDS) {
    expect(descriptor?.mcp?.description).toContain(`- ${kind}: ${requiredText(kind)}.`);
  }
});
