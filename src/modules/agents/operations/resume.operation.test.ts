import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { ResumeOperation } from "./resume.operation.ts";

test("the resume operation is declared and builds into a registry", () => {
  const [descriptor] = createRegistry([ResumeOperation], []).operations;

  expect(descriptor?.name).toBe("agents.resume");
  expect(descriptor?.surfaces.includes("rpc")).toBe(true);
});
