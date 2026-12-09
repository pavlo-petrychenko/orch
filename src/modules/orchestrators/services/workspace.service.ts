import { Service } from "@/core/base/service.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { joinAbs, resolveUserPath } from "@/core/utils/paths.utils.ts";
import { err, ok } from "@/core/utils/result.utils.ts";
import {
  chooseWorkspace,
  workspaceIds,
} from "@/modules/orchestrators/utils/workspace.utils.ts";

/** Where an orchestrator works and the repos that come with it. */
export type ResolvedWorkspace = {
  readonly path: AbsPath;
  readonly repos: readonly AbsPath[];
};

const GIT_DIRNAME = ".git";

/** Turns what `orch new --workspace` was given (a configured id, `other`, or a folder)
 * into the folder an orchestrator starts in and its scope repos. */
export class WorkspaceService extends Service {
  /** `own` is the orchestrator's home folder: `other` means no workspace, so it works
   * there, with no repos. */
  async resolve(
    raw: string,
    own: AbsPath,
  ): Promise<Result<ResolvedWorkspace, OperationError>> {
    const choice = chooseWorkspace(raw, this.config.workspaces);
    if (choice === null) {
      return err({
        code: "invalid_input",
        message: `"${raw}" is neither a workspace (${workspaceIds(this.config.workspaces)}) nor an absolute path`,
      });
    }
    if (choice.kind === "other") return ok({ path: own, repos: [] });
    const folder = await this.folder(choice.raw);
    if (!folder.ok) return folder;
    return ok({ path: folder.value, repos: await this.reposIn(folder.value) });
  }

  async folder(raw: string): Promise<Result<AbsPath, OperationError>> {
    const { env, fs } = this.gateways;
    const path = resolveUserPath(raw, env.home());
    if (path === null) {
      return err({ code: "invalid_input", message: `not an absolute path: ${raw}` });
    }
    const isFolder = await fs
      .stat(path)
      .then((stat) => stat.isDirectory)
      .catch(() => false);
    if (!isFolder) return err({ code: "not_found", message: `no folder ${path}` });
    return ok(path);
  }

  /** The git repos directly under `workspace`, by name. A repo has a `.git` folder: a
   * worktree (its `.git` is a file) belongs to its repo, and a hidden or nested folder
   * is not looked at. */
  private async reposIn(workspace: AbsPath): Promise<readonly AbsPath[]> {
    const { fs } = this.gateways;
    const names = await fs.readDir(workspace).catch(() => []);
    const found = await Promise.all(
      names
        .filter((name) => !name.startsWith("."))
        .map(async (name) => {
          const path = joinAbs(workspace, name);
          const isRepo = await fs
            .stat(joinAbs(path, GIT_DIRNAME))
            .then((stat) => stat.isDirectory)
            .catch(() => false);
          return isRepo ? [path] : [];
        }),
    );
    return found.flat().toSorted();
  }
}
