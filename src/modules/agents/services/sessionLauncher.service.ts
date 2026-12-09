import { Service } from "@/core/base/service.base.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { tryAbsPath } from "@/core/utils/paths.utils.ts";
import { err, ok } from "@/core/utils/result.utils.ts";
import { TrustWatchService } from "@/modules/agents/services/trustWatch.service.ts";
import type {
  SessionSpec,
  StartedSession,
} from "@/modules/agents/types/agents.typedefs.ts";
import { launchArgv, type SessionMode } from "@/modules/agents/utils/launchArgv.utils.ts";
import type { Launch } from "@/modules/journal/index.ts";
import { SentTextsService } from "@/modules/wakes/index.ts";

/** The folders a session is started with: its cwd and every `--add-dir`. */
function sessionFolders(launch: Launch): readonly string[] {
  const added = launch.flags.flatMap((flag, index) => {
    const next = launch.flags[index + 1];
    return flag === "--add-dir" && next !== undefined ? [next] : [];
  });
  return [launch.cwd, ...added];
}

/** Starts a Claude session in a new Herdr space, in the background, and labels its
 * terminal so orch owns it from its first hook. A terminal orch cannot label is one
 * it cannot own, so its space is closed again. */
export class SessionLauncherService extends Service {
  private readonly trust = this.makeShared(TrustWatchService);
  private readonly sentTexts = this.makeShared(SentTextsService);

  async start(spec: SessionSpec): Promise<Result<StartedSession, string>> {
    const folder = tryAbsPath(spec.launch.cwd);
    if (folder === null)
      return err(`the session folder is not absolute: ${spec.launch.cwd}`);
    const argv = launchArgv(spec.launch, spec.session);
    const { herdrApp, herdrCore, logger } = this.gateways;
    const opened = await herdrApp.spaceNew({
      name: spec.spaceName,
      folder,
      argv,
      task: spec.task,
      focus: "background",
    });
    if (!opened.ok) return err(`Herdr did not open a space: ${opened.error.message}`);
    const { spaceId, terminalId } = opened.value;
    // The first message is orch's, so its UserPromptSubmit must not read as a person
    // at the keyboard, which would hold back the agent's wakes.
    if (spec.task !== null) this.sentTexts.record(terminalId, spec.task);
    const labelled = await herdrCore.terminalLabel(terminalId, spec.labels);
    if (!labelled.ok) {
      await herdrApp.spaceClose(spaceId);
      return err(`could not label ${terminalId}: ${labelled.error.message}`);
    }
    logger.info(`started ${spec.spaceName} in ${terminalId}: ${argv.join(" ")}`);
    this.trust.watch(terminalId, sessionFolders(spec.launch), spec.trustRoots);
    return ok({ terminalId, spaceId, argv });
  }

  /** Ends what is left of a session before it starts again: its terminal, only while
   * it still carries orch's label (Herdr reuses ids after a reboot), and its space. */
  async retire(
    old: { readonly terminalId: string; readonly label: string; readonly id: string },
    spaceId: string | null,
  ): Promise<void> {
    const { herdrApp, herdrCore, logger } = this.gateways;
    const found =
      old.terminalId === "" ? null : await herdrCore.terminalGet(old.terminalId);
    if (
      found?.ok === true &&
      found.value.live &&
      found.value.labels[old.label] === old.id
    ) {
      await herdrCore.terminalKill(old.terminalId);
    }
    if (spaceId === null) return;
    const closed = await herdrApp.spaceClose(spaceId);
    if (!closed.ok)
      logger.debug(`old space ${spaceId} not closed: ${closed.error.message}`);
  }

  /** Resume only what has a transcript: a session nobody spoke to has nothing to
   * resume, and `--resume` would fail, so it starts new with the same id. */
  async modeFor(cwd: string, sessionId: string): Promise<SessionMode> {
    const folder = tryAbsPath(cwd);
    if (folder === null) return { kind: "new", sessionId };
    const found = await this.gateways.claudeFiles.sessionTranscript(folder, sessionId);
    const exists = found.ok && found.value !== null;
    return { kind: exists ? "resume" : "new", sessionId };
  }
}
