import { Service } from "@/core/base/service.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { joinAbs } from "@/core/utils/paths.utils.ts";
import { err, ok } from "@/core/utils/result.utils.ts";
import {
  DIAGRAM_EXTENSIONS,
  type DIAGRAM_KINDS,
  MAX_COMPILER_ERROR_CHARS,
  MAX_IMAGE_BYTES,
  MISSING_BINARY_EXIT_CODE,
  RENDER_DIRNAME,
} from "@/modules/images/constants/images.constants.ts";
import {
  ImageStoreService,
  type StoredImage,
} from "@/modules/images/services/imageStore.service.ts";
import type { CompilerRun } from "@/modules/images/types/images.typedefs.ts";
import {
  type CompilerCall,
  compilerCall,
} from "@/modules/images/utils/compilerCommand.utils.ts";

const MS_PER_SECOND = 1000;

function trimmed(text: string): string {
  const flat = text.trim();
  return flat.length > MAX_COMPILER_ERROR_CHARS
    ? `${flat.slice(0, MAX_COMPILER_ERROR_CHARS)}...`
    : flat;
}

/** Turns a Mermaid or Graphviz source into a stored PNG by running the real compiler,
 * so what an agent gets back is a picture it can look at, and a diagram that does not
 * compile is refused with the compiler's own words. The work files are named by the
 * source's hash and removed when the render ends. */
export class DiagramRenderService extends Service {
  private readonly store = this.makeService(ImageStoreService);

  async render(
    kind: (typeof DIAGRAM_KINDS)[number],
    source: string,
  ): Promise<Result<StoredImage, OperationError>> {
    const { blobs, fs } = this.gateways;
    const work = joinAbs(this.ctx.paths.images, RENDER_DIRNAME);
    const key = blobs.digest(new TextEncoder().encode(`${kind}\0${source}`));
    const input = joinAbs(work, `${key}.${DIAGRAM_EXTENSIONS[kind]}`);
    const output = joinAbs(work, `${key}.png`);
    const call = compilerCall(kind, this.config.images, input, output);
    try {
      await fs.mkdir(work);
      await fs.writeFile(input, source);
      const finished = await this.run(kind, call);
      if (!finished.ok) return finished;
      const ran = finished.value;
      if (ran.exitCode === MISSING_BINARY_EXIT_CODE) {
        return err({
          code: "unavailable",
          message: `cannot run ${call.command}; set images.${kind === "dot" ? "dot_path" : "mermaid_command"} in config.toml`,
        });
      }
      if (ran.exitCode !== 0) {
        return err({
          code: "invalid_input",
          message: `the ${kind} compiler refused the diagram (exit ${ran.exitCode}): ${trimmed(ran.stderr === "" ? ran.stdout : ran.stderr)}`,
        });
      }
      const bytes = await blobs.read(output, MAX_IMAGE_BYTES);
      if (!bytes.ok) {
        return err({
          code: "internal",
          message: `the ${kind} compiler finished but wrote no image (${bytes.error})`,
        });
      }
      return await this.store.store(bytes.value);
    } finally {
      await fs.remove(input);
      await fs.remove(output);
    }
  }

  private async run(
    kind: (typeof DIAGRAM_KINDS)[number],
    call: CompilerCall,
  ): Promise<Result<CompilerRun, OperationError>> {
    try {
      const ran = await this.gateways.proc.run(call.command, call.args, {
        timeoutMs: this.config.images.renderTimeoutS * MS_PER_SECOND,
      });
      return ok(ran);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      return err({
        code: "unavailable",
        message: `the ${kind} compiler did not finish: ${reason}`,
      });
    }
  }
}
