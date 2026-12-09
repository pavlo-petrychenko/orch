const SYSTEM_FOLDERS = ["/usr/bin", "/bin", "/usr/sbin", "/sbin"];

/** The PATH orchd gets under launchd, which starts it with almost none. It is the
 * shell's PATH that ran `orch install`, then the folders of the tools orch calls
 * (`herdr-app`, `hc`, `claude`) that the shell PATH lacks, then the system folders. */
export function launchdPath(
  shellPath: string | undefined,
  tools: readonly (string | null)[],
): string {
  const shellFolders = (shellPath ?? "").split(":").filter((folder) => folder !== "");
  const toolFolders = tools.flatMap((tool) =>
    tool === null ? [] : [tool.slice(0, tool.lastIndexOf("/"))],
  );
  return [...new Set([...shellFolders, ...toolFolders, ...SYSTEM_FOLDERS])].join(":");
}
