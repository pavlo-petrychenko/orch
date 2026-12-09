import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";

export type GitError = { readonly message: string };

/** The git operations orch performs for agents' worktrees. */
export type Git = {
  readonly worktreeAdd: (
    repo: AbsPath,
    path: AbsPath,
    branch: string,
    base: string,
  ) => Promise<Result<void, GitError>>;
  readonly worktreeRemove: (
    repo: AbsPath,
    path: AbsPath,
  ) => Promise<Result<void, GitError>>;
  readonly currentBranch: (cwd: AbsPath) => Promise<Result<string, GitError>>;
  /** True when the checkout has uncommitted changes or untracked files. */
  readonly isDirty: (cwd: AbsPath) => Promise<Result<boolean, GitError>>;
};
