/** Entry points that are transports, not operations: they carry other traffic, so they
 * have no input and output schema of their own and `help` lists them by hand. */
export const TRANSPORT_ENTRIES = [
  {
    usage: "mcp",
    summary: "serve the MCP tools over stdio (Claude Code starts this)",
  },
  {
    usage: "hook <event>",
    summary: "forward a Claude Code hook to the daemon; fails open",
  },
] as const;
