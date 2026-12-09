import { expect, test } from "bun:test";

import { defaultConfig } from "@/core/utils/config.utils.ts";
import { abs } from "@/testing/fixtures/paths.fixture.ts";

import { compilerCall } from "./compilerCommand.utils.ts";

const IN = abs("/h/images/.render/in");
const OUT = abs("/h/images/.render/out.png");

test("mermaid runs through the configured command, white, three times the size", () => {
  expect(compilerCall("mermaid", defaultConfig().images, IN, OUT)).toEqual({
    command: "npx",
    args: [
      "--no-install",
      "@mermaid-js/mermaid-cli",
      "-i",
      IN,
      "-o",
      OUT,
      "-b",
      "white",
      "-s",
      "3",
      "-q",
    ],
  });
});

test("a configured path replaces the default mermaid command", () => {
  const images = { ...defaultConfig().images, mermaidCommand: ["/opt/mmdc"] };

  expect(compilerCall("mermaid", images, IN, OUT).command).toBe("/opt/mmdc");
});

test("dot writes a 130 dpi PNG", () => {
  expect(
    compilerCall("dot", { ...defaultConfig().images, dotPath: "/opt/dot" }, IN, OUT),
  ).toEqual({
    command: "/opt/dot",
    args: ["-Tpng", "-Gdpi=130", "-o", OUT, IN],
  });
});
