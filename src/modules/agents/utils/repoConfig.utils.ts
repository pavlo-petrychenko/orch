import type { Config, RepoConfig } from "@/core/schemas/config.schema.ts";
import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import { parentDir, resolveUserPath } from "@/core/utils/paths.utils.ts";
import type { TemplateValues } from "@/modules/agents/utils/commandTemplate.utils.ts";

const DEFAULT_REPO: RepoConfig = {
  worktree: "git worktree add -b {branch} {folder} {base}",
  folder: "{repo_parent}/{repo_name}-{name}",
  base: "HEAD",
  services: "",
};

/** The `[repos."<path>"]` entry for a repo, matched after `~` expansion; the defaults
 * when there is none. */
export function repoConfigFor(
  repos: Config["repos"],
  repo: AbsPath,
  home: AbsPath,
): RepoConfig {
  const entry = Object.entries(repos).find(
    ([key]) => resolveUserPath(key, home) === repo,
  );
  return entry?.[1] ?? DEFAULT_REPO;
}

/** The placeholders a repo's templates see, before the folder is known. */
export function repoValues(
  repo: AbsPath,
  name: string,
  branch: string,
  base: string,
  services: string,
): TemplateValues {
  return {
    repo,
    repo_parent: parentDir(repo),
    repo_name: repo.slice(repo.lastIndexOf("/") + 1),
    name,
    branch,
    base,
    services,
  };
}
