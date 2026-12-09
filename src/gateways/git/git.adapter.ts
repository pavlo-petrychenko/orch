import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import type { Proc } from "@/gateways/process/process.typedefs.ts";

import type { Git, GitError } from "./git.typedefs.ts";

const GIT_TIMEOUT_MS = 60_000;

/** The real `Git`: the `git` binary, run with `-C` so no call depends on the daemon's
 * own working directory. */
export class GitAdapter implements Git {
  constructor(private readonly proc: Proc) {}

  async worktreeAdd(
    repo: AbsPath,
    path: AbsPath,
    branch: string,
    base: string,
  ): Promise<Result<void, GitError>> {
    const ran = await this.git(repo, ["worktree", "add", "-b", branch, path, base]);
    return ran.ok ? { ok: true, value: undefined } : ran;
  }

  async worktreeRemove(repo: AbsPath, path: AbsPath): Promise<Result<void, GitError>> {
    const ran = await this.git(repo, ["worktree", "remove", path]);
    return ran.ok ? { ok: true, value: undefined } : ran;
  }

  async currentBranch(cwd: AbsPath): Promise<Result<string, GitError>> {
    const ran = await this.git(cwd, ["rev-parse", "--abbrev-ref", "HEAD"]);
    return ran.ok ? { ok: true, value: ran.value.trim() } : ran;
  }

  async isDirty(cwd: AbsPath): Promise<Result<boolean, GitError>> {
    const ran = await this.git(cwd, ["status", "--porcelain"]);
    return ran.ok ? { ok: true, value: ran.value.trim() !== "" } : ran;
  }

  private async git(
    cwd: AbsPath,
    args: readonly string[],
  ): Promise<Result<string, GitError>> {
    try {
      const result = await this.proc.run("git", ["-C", cwd, ...args], {
        timeoutMs: GIT_TIMEOUT_MS,
      });
      if (result.exitCode === 0) return { ok: true, value: result.stdout };
      const said = (result.stderr || result.stdout).trim();
      return { ok: false, error: { message: `git ${args[0] ?? ""}: ${said}` } };
    } catch (error) {
      return {
        ok: false,
        error: { message: error instanceof Error ? error.message : String(error) },
      };
    }
  }
}
