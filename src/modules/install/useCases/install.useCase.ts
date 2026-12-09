import { UseCase } from "@/core/base/useCase.base.ts";
import type { JsonValue } from "@/core/types/json.typedefs.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { expandHome, joinAbs, parentDir, tryAbsPath } from "@/core/utils/paths.utils.ts";
import { err, ok } from "@/core/utils/result.utils.ts";
import {
  DEFAULT_LAUNCHD_DIR,
  DEFAULT_MCP_FILE,
  DEFAULT_SETTINGS_FILE,
  LAUNCHD_LABEL,
  LAUNCHD_LOG_FILENAME,
  MCP_PERMISSION,
  MCP_SERVER_NAME,
  RECORD_VERSION,
} from "@/modules/install/constants/install.constants.ts";
import { launchdPlist } from "@/modules/install/formatters/launchdPlist.formatter.ts";
import {
  type Added,
  type ClaudeSettings,
  ClaudeSettingsSchema,
  type InstalledFile,
  type InstallRecord,
  InstallRecordSchema,
} from "@/modules/install/schemas/claudeSettings.schema.ts";
import type {
  InstallInput,
  InstallOutput,
} from "@/modules/install/schemas/install.schema.ts";
import {
  hookCommand,
  type SettingsEdit,
  NOTHING_ADDED,
  settingsText,
  withHooks,
  withMcpServer,
  withoutHooks,
  withoutMcpServers,
  withoutPermissions,
  withPermission,
} from "@/modules/install/utils/claudeSettings.utils.ts";
import { launchdPath } from "@/modules/install/utils/launchdPath.utils.ts";

type Change = { readonly file: InstalledFile; readonly text: string };
type Outcome = Result<InstallOutput, OperationError>;

/** Writes orch into Claude Code's config: the hooks (`<orch> hook <Event>`), the MCP
 * server, and the permission for its tools; or, with `--launchd`, the launchd agent
 * that keeps orchd running. Each file is backed up first and every addition recorded
 * in `install.json`, so `--remove` takes out exactly that: the original bytes when the
 * file is as orch left it, else only orch's own entries. */
export class InstallUseCase extends UseCase<InstallInput, Outcome> {
  async execute(input: InstallInput): Promise<Outcome> {
    const record = await this.readRecord();
    if (!record.ok) return record;
    if (input.remove) return this.remove(record.value);
    const kinds = input.launchd ? ["launchd"] : ["settings", "mcp"];
    const clash = record.value?.files.find((file) => kinds.includes(file.kind));
    if (clash !== undefined) {
      return err({
        code: "conflict",
        message: `already installed in ${clash.path}; run orch install --remove first`,
      });
    }
    const self =
      input.binary === null ? this.gateways.proc.selfCommand() : [input.binary];
    const planned = input.launchd
      ? await this.planLaunchd(input, self)
      : await this.planClaude(input, self);
    if (!planned.ok) return planned;
    await planned.value.reduce(
      (previous, change) => previous.then(() => this.apply(change)),
      Promise.resolve(),
    );
    const files = [
      ...(record.value?.files ?? []),
      ...planned.value.map((change) => change.file),
    ];
    await this.writeRecord({
      version: RECORD_VERSION,
      installedAt: this.gateways.clock.nowMs(),
      files,
    });
    return ok({
      action: "installed",
      changes: planned.value.map(({ file }) => `${file.path} (${describe(file)})`),
    });
  }

  private async planClaude(
    input: InstallInput,
    self: readonly string[],
  ): Promise<Result<readonly Change[], OperationError>> {
    const settingsPath = this.path(input.settingsFile ?? DEFAULT_SETTINGS_FILE);
    const mcpPath = this.path(input.mcpFile ?? DEFAULT_MCP_FILE);
    if (!settingsPath.ok) return settingsPath;
    if (!mcpPath.ok) return mcpPath;
    const hooks = this.ctx.registry.hooks.map((hook) => ({
      event: hook.event,
      command: hookCommand(self, hook.event),
      timeoutSeconds: hook.timeoutSeconds,
    }));
    const settings = await this.edit("settings", settingsPath.value, (current) => {
      const hooked = withHooks(current, hooks);
      const allowed = withPermission(hooked.settings, MCP_PERMISSION);
      return {
        settings: allowed.settings,
        added: { ...NOTHING_ADDED, hooks: hooked.added, permissions: [...allowed.added] },
      };
    });
    if (!settings.ok) return settings;
    const [command = "orch", ...args] = self;
    const server: JsonValue = { type: "stdio", command, args: [...args, "mcp"] };
    // Both edits may target one file; the second then starts from the first's result.
    const mcp = await this.edit(
      "mcp",
      mcpPath.value,
      (current) => {
        const served = withMcpServer(current, MCP_SERVER_NAME, server);
        return {
          settings: served.settings,
          added: { ...NOTHING_ADDED, mcpServers: [...served.added] },
        };
      },
      settingsPath.value === mcpPath.value ? settings.value : null,
    );
    if (!mcp.ok) return mcp;
    return ok(
      settingsPath.value === mcpPath.value
        ? [merged(settings.value, mcp.value)]
        : [settings.value, mcp.value],
    );
  }

  private async planLaunchd(
    input: InstallInput,
    self: readonly string[],
  ): Promise<Result<readonly Change[], OperationError>> {
    const dir = this.path(input.launchdDir ?? DEFAULT_LAUNCHD_DIR);
    if (!dir.ok) return dir;
    const path = joinAbs(dir.value, `${LAUNCHD_LABEL}.plist`);
    const text = launchdPlist({
      label: LAUNCHD_LABEL,
      programArguments: [...self, "daemon", "run"],
      orchHome: this.ctx.paths.home,
      path: launchdPath(this.gateways.env.get("PATH"), [
        this.gateways.proc.locate(this.ctx.config.herdr.app),
        this.gateways.proc.locate("hc"),
        this.gateways.proc.locate(this.ctx.config.orchestrators.claude),
      ]),
      logPath: joinAbs(this.ctx.paths.home, LAUNCHD_LOG_FILENAME),
    });
    const before = await this.readIfExists(path);
    return ok([{ file: this.fileEntry("launchd", path, before, NOTHING_ADDED), text }]);
  }

  /** Reads a JSON file (absent is empty), applies `change`, and plans the write. */
  private async edit(
    kind: InstalledFile["kind"],
    path: AbsPath,
    change: (current: ClaudeSettings) => SettingsEdit<Added>,
    after: Change | null = null,
  ): Promise<Result<Change, OperationError>> {
    const before = after === null ? await this.readIfExists(path) : null;
    const parsed = parseSettings(after?.text ?? before ?? "{}");
    if (parsed === null) {
      return err({
        code: "invalid_input",
        message: `${path} is not a JSON object orch can edit`,
      });
    }
    const changed = change(parsed);
    const file = after?.file ?? this.fileEntry(kind, path, before, changed.added);
    return ok({
      file: after === null ? file : { ...file, added: changed.added },
      text: settingsText(changed.settings),
    });
  }

  private fileEntry(
    kind: InstalledFile["kind"],
    path: AbsPath,
    before: string | null,
    added: Added,
  ): InstalledFile {
    const stamp = `${this.gateways.clock.nowMs()}-${kind}`;
    return {
      kind,
      path,
      existed: before !== null,
      backup: before === null ? null : joinAbs(this.ctx.paths.install, `${stamp}.backup`),
      written: joinAbs(this.ctx.paths.install, `${stamp}.written`),
      added,
    };
  }

  /** Backup first, then the file itself (atomically), then the copy of what was written. */
  private async apply(change: Change): Promise<void> {
    const { fs } = this.gateways;
    await fs.mkdir(this.ctx.paths.install);
    const backup = change.file.backup === null ? null : tryAbsPath(change.file.backup);
    if (backup !== null)
      await fs.writeFile(backup, await fs.readFile(this.abs(change.file.path)));
    await this.writeAtomic(this.abs(change.file.path), change.text);
    await fs.writeFile(this.abs(change.file.written), change.text);
  }

  private async remove(record: InstallRecord | null): Promise<Outcome> {
    if (record === null)
      return err({ code: "not_found", message: "orch is not installed" });
    // One file at a time, newest first: two entries may name the same file.
    const changes = await record.files
      .toReversed()
      .reduce(
        (previous, file) =>
          previous.then(async (done) => [...done, await this.undo(file)]),
        Promise.resolve<readonly string[]>([]),
      );
    await this.gateways.fs.remove(this.ctx.paths.installRecord);
    return ok({ action: "removed", changes: [...changes] });
  }

  private async undo(file: InstalledFile): Promise<string> {
    const { fs } = this.gateways;
    const path = this.abs(file.path);
    const current = await this.readIfExists(path);
    const written = await fs.readFile(this.abs(file.written)).catch(() => null);
    if (current !== null && current === written) {
      if (file.backup === null) await fs.remove(path);
      else await this.writeAtomic(path, await fs.readFile(this.abs(file.backup)));
      return `${file.path}: restored as it was`;
    }
    if (current === null) return `${file.path}: already gone`;
    if (file.kind === "launchd") {
      await fs.remove(path);
      return `${file.path}: removed`;
    }
    const parsed = parseSettings(current);
    if (parsed === null) return `${file.path}: not JSON any more, left as it is`;
    const cleaned = withoutMcpServers(
      withoutPermissions(withoutHooks(parsed, file.added.hooks), file.added.permissions),
      file.added.mcpServers,
    );
    await this.writeAtomic(path, settingsText(cleaned));
    return `${file.path}: changed since install; removed orch's entries only`;
  }

  private async readIfExists(path: AbsPath): Promise<string | null> {
    const { fs } = this.gateways;
    return (await fs.exists(path)) ? fs.readFile(path) : null;
  }

  private async readRecord(): Promise<Result<InstallRecord | null, OperationError>> {
    const { fs } = this.gateways;
    const path = this.ctx.paths.installRecord;
    if (!(await fs.exists(path))) return ok(null);
    try {
      return ok(InstallRecordSchema.parse(JSON.parse(await fs.readFile(path))));
    } catch {
      return err({
        code: "internal",
        message: `${path} is unreadable; fix or delete it by hand`,
      });
    }
  }

  private async writeRecord(record: InstallRecord): Promise<void> {
    await this.writeAtomic(
      this.ctx.paths.installRecord,
      `${JSON.stringify(record, null, 2)}\n`,
    );
  }

  private async writeAtomic(path: AbsPath, text: string): Promise<void> {
    const { fs } = this.gateways;
    await fs.mkdir(parentDir(path));
    const temp = tryAbsPath(`${path}.orch-tmp`) ?? path;
    await fs.writeFile(temp, text);
    await fs.rename(temp, path);
  }

  private path(raw: string): Result<AbsPath, OperationError> {
    const path = tryAbsPath(expandHome(raw, this.gateways.env.home()));
    return path === null
      ? err({ code: "invalid_input", message: `${raw} is not an absolute path` })
      : ok(path);
  }

  /** A path this use case wrote into the record itself. */
  private abs(raw: string): AbsPath {
    const path = tryAbsPath(raw);
    if (path === null) throw new Error(`recorded path is not absolute: ${raw}`);
    return path;
  }
}

function parseSettings(text: string): ClaudeSettings | null {
  try {
    const parsed = ClaudeSettingsSchema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** One file that holds both the settings and the MCP server: one change, one backup. */
function merged(settings: Change, mcp: Change): Change {
  const added = {
    hooks: settings.file.added.hooks,
    permissions: settings.file.added.permissions,
    mcpServers: mcp.file.added.mcpServers,
  };
  return { file: { ...settings.file, added }, text: mcp.text };
}

function describe(file: InstalledFile): string {
  if (file.kind === "launchd") return "launchd agent, not loaded";
  const parts = [
    file.added.hooks.length > 0 ? `${file.added.hooks.length} hooks` : null,
    file.added.permissions.length > 0
      ? `permission ${file.added.permissions.join(", ")}`
      : null,
    file.added.mcpServers.length > 0
      ? `MCP server ${file.added.mcpServers.join(", ")}`
      : null,
  ].filter((part) => part !== null);
  return parts.length === 0 ? "nothing new" : parts.join(", ");
}
