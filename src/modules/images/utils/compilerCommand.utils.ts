import type { Config } from "@/core/schemas/config.schema.ts";
import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import type { DIAGRAM_KINDS } from "@/modules/images/constants/images.constants.ts";

export type CompilerCall = {
  readonly command: string;
  readonly args: readonly string[];
};

/** The compiler call that turns a diagram file into a PNG. Mermaid renders at three
 * times the size on white, dot at 130 dpi: the settings that read well in the queue. */
export function compilerCall(
  kind: (typeof DIAGRAM_KINDS)[number],
  images: Config["images"],
  source: AbsPath,
  output: AbsPath,
): CompilerCall {
  if (kind === "dot") {
    return {
      command: images.dotPath,
      args: ["-Tpng", "-Gdpi=130", "-o", output, source],
    };
  }
  const [command = "npx", ...prefix] = images.mermaidCommand;
  return {
    command,
    args: [...prefix, "-i", source, "-o", output, "-b", "white", "-s", "3", "-q"],
  };
}
