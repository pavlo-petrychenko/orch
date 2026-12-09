import type { JsonValue } from "@/core/types/json.typedefs.ts";
import type { Draft } from "@/modules/events/index.ts";
import {
  BASH_TOOL,
  MAX_CODE_CHARS,
  MAX_TITLE_CHARS,
} from "@/modules/gates/constants/gates.constants.ts";
import { ToolSummaryInputSchema } from "@/modules/gates/schemas/toolInput.schema.ts";

/** The tool call behind a permission prompt, as the hook payload gave it. */
export type PermissionRequest = {
  readonly toolName: string;
  readonly toolInput: JsonValue;
  readonly suggestions: readonly JsonValue[];
};

function cut(text: string, max: number): string {
  const flat = text.replaceAll(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

function callText(request: PermissionRequest) {
  const input = ToolSummaryInputSchema.safeParse(request.toolInput);
  const command = input.success ? input.data.command : undefined;
  if (request.toolName === BASH_TOOL && command !== undefined) {
    return { text: command.slice(0, MAX_CODE_CHARS), lang: "sh" };
  }
  const text = JSON.stringify(request.toolInput, null, 2) ?? "";
  return { text: text.slice(0, MAX_CODE_CHARS) || request.toolName, lang: "json" };
}

function summaryOf(request: PermissionRequest): string {
  const input = ToolSummaryInputSchema.safeParse(request.toolInput);
  if (!input.success) return "";
  return input.data.command ?? input.data.file_path ?? input.data.url ?? "";
}

/** The event an agent's permission prompt becomes: its title says the tool and what it
 * does, and the one code block holds the exact call, since that is what the person decides on. */
export function permissionDraft(request: PermissionRequest, agentName: string): Draft {
  const summary = summaryOf(request);
  const { text, lang } = callText(request);
  return {
    kind: "permission",
    priority: 1,
    title: cut(
      summary === "" ? request.toolName : `${request.toolName}: ${summary}`,
      MAX_TITLE_CHARS,
    ),
    line: `${agentName} asks to use ${request.toolName}`,
    blocks: [{ type: "code", title: request.toolName, lang, text }],
    dedupeKey: null,
    permission: {
      toolName: request.toolName,
      toolInput: request.toolInput,
      suggestions: [...request.suggestions],
    },
  };
}
