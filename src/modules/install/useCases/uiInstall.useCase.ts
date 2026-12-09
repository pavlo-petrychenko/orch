import { UseCase } from "@/core/base/useCase.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { joinAbs, parentDir, tryAbsPath } from "@/core/utils/paths.utils.ts";
import { err, ok } from "@/core/utils/result.utils.ts";
import { HERDR_FILES } from "@/modules/install/constants/herdrAssets.constants.ts";
import {
  HERDR_CHECK_TIMEOUT_MS,
  IMAGE_LINK,
  KEYS_FILE,
  LAYOUT_FILE,
  MOD_DIR,
  MOD_INSTALL_FILE,
  UI_KEYS,
  UI_RECORD_FILENAME,
  UI_RECORD_VERSION,
} from "@/modules/install/constants/uiInstall.constants.ts";
import {
  parseKeysFile,
  type UiInstallInput,
  type UiInstallOutput,
  type UiInstallRecord,
  UiInstallRecordSchema,
} from "@/modules/install/schemas/uiInstall.schema.ts";
import {
  keysText,
  withKeys,
  withoutKeys,
} from "@/modules/install/utils/keysFile.utils.ts";
import { herdrHomeOf } from "@/modules/ui/index.ts";

type Outcome = Result<UiInstallOutput, OperationError>;
type Planned = { readonly path: AbsPath; readonly text: string };

const HERDR_APP = "herdr-app";

/** Copies the orch mod and layout into a Herdr home, links `data/orch-img` to orch's
 * images and adds orch's keys; `--remove` takes out exactly what the record lists. It
 * never touches another mod or layout and never switches the layout the person sees. */
export class UiInstallUseCase extends UseCase<UiInstallInput, Outcome> {
  async execute(input: UiInstallInput): Promise<Outcome> {
    const record = await this.readRecord();
    if (!record.ok) return record;
    if (input.remove) return this.remove(record.value);
    if (record.value !== null) {
      return err({
        code: "conflict",
        message: `already installed in ${record.value.herdrHome}; run orch ui install --remove first`,
      });
    }
    const { env } = this.gateways;
    const home = herdrHomeOf(input.herdrHome, env.get, env.home());
    if (home === null) {
      return err({
        code: "invalid_input",
        message: "--herdr-home must be an absolute path",
      });
    }
    const taken = await this.firstTaken(home);
    if (taken !== null) {
      return err({
        code: "conflict",
        message: `${taken} exists and is not orch's; move it away first`,
      });
    }
    const keysPath = joinAbs(home, KEYS_FILE);
    const keysBefore = await this.readIfExists(keysPath);
    const keys = parseKeysFile(keysBefore ?? "{}");
    if (keys === null) {
      return err({
        code: "invalid_input",
        message: `${keysPath} is not a keys file orch can edit`,
      });
    }
    const merged = withKeys(keys, UI_KEYS);
    if (!merged.ok)
      return err({ code: "conflict", message: `${keysPath}: ${merged.error}` });
    const self =
      input.binary === null ? this.gateways.proc.selfCommand() : [input.binary];
    const files = this.plan(home, self);
    await files.reduce(
      (previous, file) => previous.then(() => this.write(file)),
      Promise.resolve(),
    );
    const link = { path: joinAbs(home, IMAGE_LINK), target: this.ctx.paths.images };
    await this.gateways.fs.mkdir(link.target);
    await this.gateways.fs.mkdir(parentDir(link.path));
    await this.gateways.fs.symlink(link.target, link.path);
    const keysRecord = await this.writeKeys(
      keysPath,
      keysBefore,
      keysText(merged.value.keys),
    );
    await this.writeRecord({
      version: UI_RECORD_VERSION,
      installedAt: this.gateways.clock.nowMs(),
      herdrHome: home,
      files: files.map((file) => ({ path: file.path, hash: this.hash(file.text) })),
      link,
      keys: { ...keysRecord, added: [...merged.value.added] },
    });
    const check = await this.check(home);
    return ok({
      action: "installed",
      herdrHome: home,
      changes: [
        `${joinAbs(home, MOD_DIR)} (${files.filter((file) => file.path.startsWith(`${joinAbs(home, MOD_DIR)}/`)).length} files)`,
        String(joinAbs(home, LAYOUT_FILE)),
        `${link.path} -> ${link.target}`,
        `${keysPath}: ${merged.value.added.map((key) => `${key.key} ${key.action}`).join(", ") || "keys already there"}`,
        check,
      ],
    });
  }

  private plan(home: AbsPath, self: readonly string[]): readonly Planned[] {
    const copied = HERDR_FILES.map((file) => ({
      path: joinAbs(home, file.path),
      text: file.text,
    }));
    const pointer = { orch: [...self], orchHome: this.ctx.paths.home };
    return [
      ...copied,
      {
        path: joinAbs(home, MOD_INSTALL_FILE),
        text: `${JSON.stringify(pointer, null, 2)}\n`,
      },
    ];
  }

  private async firstTaken(home: AbsPath): Promise<string | null> {
    const { fs } = this.gateways;
    const paths = [MOD_DIR, LAYOUT_FILE, IMAGE_LINK].map((path) => joinAbs(home, path));
    const found = await Promise.all(
      paths.map(
        async (path) => (await fs.exists(path)) || (await fs.readLink(path)) !== null,
      ),
    );
    return paths.find((_path, index) => found[index]) ?? null;
  }

  private async writeKeys(
    path: AbsPath,
    before: string | null,
    text: string,
  ): Promise<Omit<UiInstallRecord["keys"], "added">> {
    const { fs } = this.gateways;
    const stamp = `${this.gateways.clock.nowMs()}-herdr-keys`;
    const backup =
      before === null ? null : joinAbs(this.ctx.paths.install, `${stamp}.backup`);
    const written = joinAbs(this.ctx.paths.install, `${stamp}.written`);
    await fs.mkdir(this.ctx.paths.install);
    if (backup !== null && before !== null) await fs.writeFile(backup, before);
    await this.write({ path, text });
    await fs.writeFile(written, text);
    return { path, backup, written };
  }

  /** `herdr-app check` loads the copied mod once, as Herdr will. */
  private async check(home: AbsPath): Promise<string> {
    const modDir = joinAbs(home, MOD_DIR);
    const result = await this.gateways.proc
      .run(HERDR_APP, ["check", modDir], {
        timeoutMs: HERDR_CHECK_TIMEOUT_MS,
        env: { HERDR_APP_HOME: home },
      })
      .catch((error: Error) => ({ exitCode: -1, stdout: "", stderr: error.message }));
    const said = `${result.stdout}${result.stderr}`.trim().split("\n").at(-1) ?? "";
    return result.exitCode === 0
      ? `herdr-app check: ${said || "passed"}`
      : `herdr-app check FAILED (${result.exitCode}): ${said}`;
  }

  private async remove(record: UiInstallRecord | null): Promise<Outcome> {
    if (record === null)
      return err({ code: "not_found", message: "the orch UI is not installed" });
    const { fs } = this.gateways;
    const files = await record.files.reduce(
      (previous, file) =>
        previous.then(async (done) => [...done, await this.undoFile(file)]),
      Promise.resolve<readonly string[]>([]),
    );
    const left = files.filter((line) => line.endsWith("left as it is"));
    const modDir = joinAbs(this.abs(record.herdrHome), MOD_DIR);
    if (left.length === 0) await fs.remove(modDir);
    const link = this.abs(record.link.path);
    const linked = (await fs.readLink(link)) === record.link.target;
    if (linked) await fs.remove(link);
    const keys = await this.undoKeys(record.keys);
    await fs.remove(joinAbs(this.ctx.paths.home, UI_RECORD_FILENAME));
    return ok({
      action: "removed",
      herdrHome: record.herdrHome,
      changes: [
        `${modDir}: ${left.length === 0 ? "removed" : `kept ${left.length} files changed by hand`}`,
        ...left,
        `${link}: ${linked ? "removed" : "not orch's link any more, left as it is"}`,
        keys,
      ],
    });
  }

  private async undoFile(file: UiInstallRecord["files"][number]): Promise<string> {
    const path = this.abs(file.path);
    const current = await this.readIfExists(path);
    if (current === null) return `${file.path}: already gone`;
    if (this.hash(current) !== file.hash)
      return `${file.path}: changed since install, left as it is`;
    await this.gateways.fs.remove(path);
    return `${file.path}: removed`;
  }

  private async undoKeys(keys: UiInstallRecord["keys"]): Promise<string> {
    const { fs } = this.gateways;
    const path = this.abs(keys.path);
    const current = await this.readIfExists(path);
    const written = await fs.readFile(this.abs(keys.written)).catch(() => null);
    if (current === null) return `${keys.path}: already gone`;
    if (current === written) {
      if (keys.backup === null) await fs.remove(path);
      else await this.write({ path, text: await fs.readFile(this.abs(keys.backup)) });
      return `${keys.path}: restored as it was`;
    }
    const parsed = parseKeysFile(current);
    if (parsed === null) return `${keys.path}: not JSON any more, left as it is`;
    await this.write({ path, text: keysText(withoutKeys(parsed, keys.added)) });
    return `${keys.path}: changed since install; removed orch's keys only`;
  }

  private hash(text: string): string {
    return this.gateways.blobs.digest(new TextEncoder().encode(text));
  }

  private async readIfExists(path: AbsPath): Promise<string | null> {
    const { fs } = this.gateways;
    return (await fs.exists(path)) ? fs.readFile(path) : null;
  }

  private async readRecord(): Promise<Result<UiInstallRecord | null, OperationError>> {
    const path = joinAbs(this.ctx.paths.home, UI_RECORD_FILENAME);
    const text = await this.readIfExists(path);
    if (text === null) return ok(null);
    try {
      return ok(UiInstallRecordSchema.parse(JSON.parse(text)));
    } catch {
      return err({
        code: "internal",
        message: `${path} is unreadable; fix or delete it by hand`,
      });
    }
  }

  private async writeRecord(record: UiInstallRecord): Promise<void> {
    const path = joinAbs(this.ctx.paths.home, UI_RECORD_FILENAME);
    await this.write({ path, text: `${JSON.stringify(record, null, 2)}\n` });
  }

  /** Atomic: a half-written mod file would reload in Herdr as a broken build. */
  private async write(file: Planned): Promise<void> {
    const { fs } = this.gateways;
    await fs.mkdir(parentDir(file.path));
    const temp = tryAbsPath(`${file.path}.orch-tmp`) ?? file.path;
    await fs.writeFile(temp, file.text);
    await fs.rename(temp, file.path);
  }

  private abs(raw: string): AbsPath {
    const path = tryAbsPath(raw);
    if (path === null) throw new Error(`recorded path is not absolute: ${raw}`);
    return path;
  }
}
