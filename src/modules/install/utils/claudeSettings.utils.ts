import type { JsonValue } from "@/core/types/json.typedefs.ts";
import { SHELL_SAFE } from "@/modules/install/constants/install.constants.ts";
import type {
  Added,
  ClaudeSettings,
} from "@/modules/install/schemas/claudeSettings.schema.ts";

export type HookToAdd = {
  readonly event: string;
  readonly command: string;
  readonly timeoutSeconds: number;
};

/** Settings after a change, and what the change added. */
export type SettingsEdit<T> = { readonly settings: ClaudeSettings; readonly added: T };

export const NOTHING_ADDED: Added = { hooks: [], permissions: [], mcpServers: [] };

function quote(word: string): string {
  return SHELL_SAFE.test(word) ? word : `'${word.replaceAll("'", `'\\''`)}'`;
}

/** The shell command Claude Code runs for a hook: orch itself, then `hook <Event>`. */
export function hookCommand(self: readonly string[], event: string): string {
  return [...self, "hook", event].map(quote).join(" ");
}

/** Adds each hook as its own group, unless that exact command is there already. */
export function withHooks(
  settings: ClaudeSettings,
  hooks: readonly HookToAdd[],
): SettingsEdit<Added["hooks"]> {
  const all = { ...settings.hooks };
  const added: Added["hooks"][number][] = [];
  for (const hook of hooks) {
    const groups = all[hook.event] ?? [];
    const present = groups.some((group) =>
      group.hooks.some((entry) => entry.command === hook.command),
    );
    if (present) continue;
    const entry = {
      type: "command",
      command: hook.command,
      timeout: hook.timeoutSeconds,
    };
    all[hook.event] = [...groups, { hooks: [entry] }];
    added.push({ event: hook.event, command: hook.command });
  }
  return { settings: { ...settings, hooks: all }, added };
}

export function withoutHooks(
  settings: ClaudeSettings,
  hooks: Added["hooks"],
): ClaudeSettings {
  if (settings.hooks === undefined || hooks.length === 0) return settings;
  const all = { ...settings.hooks };
  for (const hook of hooks) {
    const groups = (all[hook.event] ?? []).flatMap((group) => {
      const kept = group.hooks.filter((entry) => entry.command !== hook.command);
      if (kept.length === group.hooks.length) return [group];
      return kept.length === 0 ? [] : [Object.assign({}, group, { hooks: kept })];
    });
    if (groups.length === 0) delete all[hook.event];
    else all[hook.event] = groups;
  }
  const { hooks: _dropped, ...rest } = settings;
  return Object.keys(all).length === 0 ? rest : { ...rest, hooks: all };
}

export function withPermission(
  settings: ClaudeSettings,
  permission: string,
): SettingsEdit<readonly string[]> {
  const allow = settings.permissions?.allow ?? [];
  if (allow.includes(permission)) return { settings, added: [] };
  const permissions = { ...settings.permissions, allow: [...allow, permission] };
  return { settings: { ...settings, permissions }, added: [permission] };
}

export function withoutPermissions(
  settings: ClaudeSettings,
  permissions: readonly string[],
): ClaudeSettings {
  const allow = settings.permissions?.allow;
  if (allow === undefined || permissions.length === 0) return settings;
  const kept = allow.filter((entry) => !permissions.includes(entry));
  return { ...settings, permissions: { ...settings.permissions, allow: kept } };
}

export function withMcpServer(
  settings: ClaudeSettings,
  name: string,
  server: JsonValue,
): SettingsEdit<readonly string[]> {
  if (settings.mcpServers?.[name] !== undefined) return { settings, added: [] };
  return {
    settings: { ...settings, mcpServers: { ...settings.mcpServers, [name]: server } },
    added: [name],
  };
}

export function withoutMcpServers(
  settings: ClaudeSettings,
  names: readonly string[],
): ClaudeSettings {
  if (settings.mcpServers === undefined || names.length === 0) return settings;
  const servers = Object.fromEntries(
    Object.entries(settings.mcpServers).filter(([name]) => !names.includes(name)),
  );
  return { ...settings, mcpServers: servers };
}

/** How orch writes a JSON file Claude Code reads: two-space indent, one final newline. */
export function settingsText(settings: ClaudeSettings): string {
  return `${JSON.stringify(settings, null, 2)}\n`;
}
