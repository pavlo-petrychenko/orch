import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";

import type { OrchRpcClient } from "@/cli/rpc.client.ts";
import { ORCH_VERSION } from "@/core/constants/version.constants.ts";
import { JsonRecordSchema, JsonValueSchema } from "@/core/schemas/json.schema.ts";
import type { JsonRecord, JsonValue } from "@/core/types/json.typedefs.ts";
import type { OperationDescriptor } from "@/core/types/operation.typedefs.ts";
import { describeIssues, inlineRefs } from "@/core/utils/zod.utils.ts";

export type McpDeps = {
  readonly operations: readonly OperationDescriptor[];
  readonly client: OrchRpcClient;
  readonly callTimeoutMs: number;
  readonly longCallTimeoutMs: number;
};

function mcpOperations(
  operations: readonly OperationDescriptor[],
): OperationDescriptor[] {
  return operations.filter((operation) => operation.mcp !== null);
}

function propertiesOf(schema: JsonRecord): JsonRecord {
  const properties = schema["properties"];
  const record = z.record(z.string(), JsonValueSchema).safeParse(properties);
  return record.success ? record.data : {};
}

function requiredOf(schema: JsonRecord): string[] {
  const required = z.array(z.string()).safeParse(schema["required"]);
  return required.success ? required.data : [];
}

const InlineImageSchema = z.object({ mimeType: z.string(), data: z.string() });

/** An operation's output may carry one picture under `image`: the agent gets it as an
 * MCP image it can look at, and the text keeps the rest (the id to quote). */
function toolResult(value: JsonValue) {
  const record = JsonRecordSchema.safeParse(value);
  const image = record.success ? InlineImageSchema.safeParse(record.data["image"]) : null;
  if (!record.success || image === null || !image.success) {
    return { content: [{ type: "text" as const, text: JSON.stringify(value) }] };
  }
  const { image: _picture, ...rest } = record.data;
  return {
    content: [
      { type: "image" as const, data: image.data.data, mimeType: image.data.mimeType },
      { type: "text" as const, text: JSON.stringify(rest) },
    ],
  };
}

function toolError(text: string) {
  return { isError: true, content: [{ type: "text" as const, text }] };
}

/** An MCP server whose tools are exactly the operations that declare the `mcp`
 * surface. Listing needs no daemon; calling one forwards it to the daemon, which
 * validates it again and enforces the caller's scope. */
export function buildMcpServer(deps: McpDeps): Server {
  const server = new Server(
    { name: "orch", version: ORCH_VERSION },
    { capabilities: { tools: {} } },
  );
  const exposed = mcpOperations(deps.operations);

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: exposed.flatMap((operation) => {
      if (operation.mcp === null) return [];
      const schema = inlineRefs(JsonRecordSchema.parse(z.toJSONSchema(operation.input)));
      return [
        {
          name: operation.mcp.toolName,
          description: operation.mcp.description,
          inputSchema: {
            type: "object" as const,
            properties: propertiesOf(schema),
            required: requiredOf(schema),
          },
        },
      ];
    }),
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const operation = exposed.find(
      (candidate) => candidate.mcp?.toolName === request.params.name,
    );
    if (operation === undefined) return toolError(`unknown tool: ${request.params.name}`);

    const input = operation.input.safeParse(request.params.arguments ?? {});
    if (!input.success) return toolError(describeIssues(input.error));

    const called = await deps.client.call(
      operation.name,
      JsonValueSchema.parse(input.data),
      operation.mcp?.longRunning === true ? deps.longCallTimeoutMs : deps.callTimeoutMs,
    );
    if (!called.ok) return toolError(called.error.message);
    return toolResult(called.value);
  });

  return server;
}

/** Serves MCP over this process's stdin and stdout until the client disconnects. */
export async function runMcpServer(deps: McpDeps): Promise<void> {
  const server = buildMcpServer(deps);
  await server.connect(new StdioServerTransport());
}
