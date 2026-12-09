import { Service } from "@/core/base/service.base.ts";
import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import { joinAbs } from "@/core/utils/paths.utils.ts";
import {
  HOME_BRIEFS_DIRNAME,
  HOME_CLAUDE_MD,
  HOME_NOTES_DIRNAME,
  HOME_TODO,
  ORCHESTRATORS_DIRNAME,
} from "@/modules/orchestrators/constants/orchestrators.constants.ts";
import { formatOrchestratorClaudeMd } from "@/modules/orchestrators/formatters/claudeMd.formatter.ts";

/** An orchestrator's home, `$ORCH_HOME/orchestrators/<name>/`: its role file, notes,
 * to-do list and its agents' briefs. What a person or the orchestrator wrote there is
 * never overwritten: a file that exists is kept. */
export class HomeFolderService extends Service {
  homeOf(name: string): AbsPath {
    return joinAbs(this.ctx.paths.home, ORCHESTRATORS_DIRNAME, name);
  }

  async render(
    name: string,
    workspace: string,
    scope: readonly string[],
  ): Promise<AbsPath> {
    const { fs } = this.gateways;
    const home = this.homeOf(name);
    await fs.mkdir(joinAbs(home, HOME_NOTES_DIRNAME));
    await fs.mkdir(joinAbs(home, HOME_BRIEFS_DIRNAME));
    const claudeMd = formatOrchestratorClaudeMd({
      name,
      home,
      workspace,
      scope,
      resendAfterMin: this.config.wakes.resendAfterMin,
      telegramAfterMin: this.config.wakes.telegramAfterMin,
      handedBackWakeH: this.config.events.handedBackWakeH,
      person: this.config.person,
    });
    await this.writeOnce(joinAbs(home, HOME_CLAUDE_MD), claudeMd);
    await this.writeOnce(joinAbs(home, HOME_TODO), `# ${name}: to do\n`);
    return home;
  }

  private async writeOnce(path: AbsPath, contents: string): Promise<void> {
    if (await this.gateways.fs.exists(path)) return;
    await this.gateways.fs.writeFile(path, contents);
  }
}
