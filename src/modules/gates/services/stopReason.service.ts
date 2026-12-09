import { Service } from "@/core/base/service.base.ts";
import { agentStopReason } from "@/modules/gates/utils/agentStopReason.utils.ts";
import { OrchCommandService } from "@/modules/wakes/index.ts";

/** The text of an agent's blocked Stop, naming orch by the path the install recorded. */
export class StopReasonService extends Service {
  private readonly command = this.makeShared(OrchCommandService);

  async agentReason(): Promise<string> {
    return agentStopReason(await this.command.refresh());
  }
}
