import { z } from "zod";

import { JsonValueSchema } from "@/core/schemas/json.schema.ts";

/** The parts of Claude Code's settings and MCP files orch changes. Everything else
 * is kept as it is. */
const HookCommandSchema = z.looseObject({
  type: z.string(),
  command: z.string().optional(),
  timeout: z.number().optional(),
});

const HookGroupSchema = z.looseObject({
  matcher: z.string().optional(),
  hooks: z.array(HookCommandSchema).default([]),
});

export const ClaudeSettingsSchema = z.looseObject({
  hooks: z.record(z.string(), z.array(HookGroupSchema)).optional(),
  permissions: z.looseObject({ allow: z.array(z.string()).optional() }).optional(),
  mcpServers: z.record(z.string(), JsonValueSchema).optional(),
});

const AddedSchema = z.object({
  hooks: z.array(z.object({ event: z.string(), command: z.string() })),
  permissions: z.array(z.string()),
  mcpServers: z.array(z.string()),
});

/** One file `orch install` changed: where its original bytes and the bytes orch wrote
 * are kept, and what orch added to it. */
export const InstalledFileSchema = z.object({
  kind: z.enum(["settings", "mcp", "launchd"]),
  path: z.string(),
  existed: z.boolean(),
  backup: z.string().nullable(),
  written: z.string(),
  added: AddedSchema,
});

export const InstallRecordSchema = z.object({
  version: z.number().int(),
  installedAt: z.number().int(),
  files: z.array(InstalledFileSchema),
});

export type ClaudeSettings = z.infer<typeof ClaudeSettingsSchema>;
export type Added = z.infer<typeof AddedSchema>;
export type InstalledFile = z.infer<typeof InstalledFileSchema>;
export type InstallRecord = z.infer<typeof InstallRecordSchema>;
