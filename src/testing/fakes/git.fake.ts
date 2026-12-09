import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import type { Git } from "@/gateways/git/git.typedefs.ts";

export type GitFake = Git & {
  readonly worktrees: ReadonlyMap<string, string>;
  readonly removed: readonly string[];
  readonly setBranch: (cwd: AbsPath, branch: string) => void;
  readonly setDirty: (cwd: AbsPath) => void;
};

/** A `Git` that tracks added and removed worktrees (path to branch), scripted current
 * branches and dirty checkouts, with no repository behind it. */
export function makeGitFake(): GitFake {
  const worktrees = new Map<string, string>();
  const branches = new Map<string, string>();
  const dirty = new Set<string>();
  const removed: string[] = [];
  return {
    worktrees,
    removed,
    setBranch: (cwd, branch) => void branches.set(cwd, branch),
    setDirty: (cwd) => void dirty.add(cwd),
    worktreeAdd: (_repo, path, branch) => {
      worktrees.set(path, branch);
      return Promise.resolve({ ok: true, value: undefined });
    },
    worktreeRemove: (_repo, path) => {
      worktrees.delete(path);
      removed.push(path);
      return Promise.resolve({ ok: true, value: undefined });
    },
    currentBranch: (cwd) => {
      const branch = branches.get(cwd);
      return Promise.resolve(
        branch === undefined
          ? { ok: false, error: { message: `not a git repository: ${cwd}` } }
          : { ok: true, value: branch },
      );
    },
    isDirty: (cwd) => Promise.resolve({ ok: true, value: dirty.has(cwd) }),
  };
}
