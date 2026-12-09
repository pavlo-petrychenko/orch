import { OTHER_WORKSPACE_ID } from "@/core/schemas/config.schema.ts";

export type ConfiguredWorkspace = {
  readonly id: string;
  readonly label: string;
  readonly path: string;
};

/** What `--workspace` named: the "no workspace" choice, or a folder as written. */
export type WorkspaceChoice =
  | { readonly kind: "other" }
  | { readonly kind: "folder"; readonly raw: string };

const PATH_START = /^[/~]/;

/** An id is a bare word and a path starts with `/` or `~`, so one never reads as the
 * other. Anything else is neither, and null says so. */
export function chooseWorkspace(
  raw: string,
  configured: readonly ConfiguredWorkspace[],
): WorkspaceChoice | null {
  if (raw === OTHER_WORKSPACE_ID) return { kind: "other" };
  const named = configured.find((workspace) => workspace.id === raw);
  if (named !== undefined) return { kind: "folder", raw: named.path };
  return PATH_START.test(raw) ? { kind: "folder", raw } : null;
}

/** The ids `--workspace` accepts, for an error message. */
export function workspaceIds(configured: readonly ConfiguredWorkspace[]): string {
  return [...configured.map((workspace) => workspace.id), OTHER_WORKSPACE_ID].join(", ");
}
