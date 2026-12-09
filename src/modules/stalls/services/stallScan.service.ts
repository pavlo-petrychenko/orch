import { Service } from "@/core/base/service.base.ts";
import { tryAbsPath } from "@/core/utils/paths.utils.ts";
import { AgentsService } from "@/modules/agents/index.ts";
import { type Agent, AgentRepository } from "@/modules/journal/index.ts";
import {
  SCAN_EVERY_MS,
  TRANSCRIPT_MAX_AGE_MS,
} from "@/modules/stalls/constants/stalls.constants.ts";
import { type Stall, stalledCalls } from "@/modules/stalls/utils/pendingTools.utils.ts";

/** Once a minute, reads the transcript of every `working` agent and looks for a tool
 * call with no result for `agents.stall_min` minutes. The oldest one moves the agent to
 * `stalled`, which wakes its orchestrator. A call already reported is not reported
 * again. A transcript that cannot be read is skipped, never a stall. */
export class StallScanService extends Service {
  readonly name = "stalls";
  private readonly agentsService = this.makeService(AgentsService);
  private readonly agents = this.makeRepository(AgentRepository);
  private dueAt = 0;

  nextDueAt(): number | null {
    return this.dueAt;
  }

  async tick(): Promise<void> {
    const now = this.gateways.clock.nowMs();
    if (now < this.dueAt) return;
    this.dueAt = now + SCAN_EVERY_MS;
    await this.scan();
  }

  /** One agent at a time: each read is a whole transcript. */
  async scan(): Promise<readonly Stall[]> {
    const working = this.agents.live().filter((agent) => agent.state === "working");
    return working.reduce(
      (previous, agent) =>
        previous.then(async (found) => {
          const stall = await this.scanOne(agent);
          return stall === null ? found : [...found, stall];
        }),
      Promise.resolve<readonly Stall[]>([]),
    );
  }

  private async scanOne(agent: Agent): Promise<Stall | null> {
    const stall = await this.oldestStall(agent);
    // The read took time: the agent may have moved on meanwhile.
    const current = stall === null ? null : this.agents.byId(agent.id);
    if (stall === null || current?.state !== "working") return null;
    this.agentsService.observe(
      current,
      {
        kind: "stalled",
        toolUseId: stall.toolUseId,
        detail: `${stall.toolName} has had no result for ${stall.minutes} min (a permission prompt?): ${stall.what}`,
      },
      "daemon:stalls",
    );
    return stall;
  }

  private async oldestStall(agent: Agent): Promise<Stall | null> {
    const path = agent.transcriptPath === null ? null : tryAbsPath(agent.transcriptPath);
    if (path === null) return null;
    const files = await this.gateways.claudeFiles.sessionTranscripts(
      path,
      TRANSCRIPT_MAX_AGE_MS,
    );
    if (!files.ok) {
      this.gateways.logger.warn(`stalls: cannot read ${path}: ${files.error.message}`);
      return null;
    }
    const stalls = stalledCalls(
      files.value,
      this.gateways.clock.nowMs(),
      this.config.agents.stallMin,
    );
    return stalls.find((stall) => stall.toolUseId !== agent.alertedTool) ?? null;
  }
}
