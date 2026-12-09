import type { HelpOutput } from "@/modules/meta/schemas/help.schema.ts";

type Entry = HelpOutput["commands"][number];

function section(title: string, entries: readonly Entry[]): readonly string[] {
  if (entries.length === 0) return [];
  const width = Math.max(...entries.map((entry) => entry.usage.length));
  return [
    "",
    `${title}:`,
    ...entries.map((entry) => `  ${entry.usage.padEnd(width)}  ${entry.summary}`),
  ];
}

export function formatHelp(output: HelpOutput): readonly string[] {
  return [
    `orch ${output.version}: supervisor for Claude Code orchestrators and agents`,
    "",
    "usage: orch <command> [args]",
    ...section("commands", output.commands),
    ...section("entry points", output.transports),
    ...section(
      "mcp tools",
      output.mcpTools.map((tool) => ({ usage: tool.name, summary: tool.description })),
    ),
  ];
}
