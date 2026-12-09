import { Service } from "@/core/base/service.base.ts";
import { MAX_STOP_BLOCKS } from "@/modules/gates/constants/gates.constants.ts";
import { WakesService } from "@/modules/wakes/index.ts";

type Row = { readonly wakes: string; readonly blocks: number };

/** The orchestrator's Stop gate: while it has wakes it did not ack, its Stop is
 * blocked with their text, so the model handles them without anyone typing. At most
 * `MAX_STOP_BLOCKS` blocks in a row for the same set of wakes; a Stop with
 * `stop_hook_active` false starts a new row. One instance per daemon (`makeShared`). */
export class OrchestratorStopGateService extends Service {
  private readonly wakes = this.makeService(WakesService);
  private readonly rows = new Map<string, Row>();

  /** The block reason, or null to let the orchestrator stop. */
  decide(orchestratorId: string, stopHookActive: boolean): string | null {
    const pending = this.wakes.pendingFor(orchestratorId);
    if (pending === null) {
      this.rows.delete(orchestratorId);
      return null;
    }
    const wakes = pending.wakeIds.join(",");
    const row = this.rows.get(orchestratorId);
    const blocks = stopHookActive && row?.wakes === wakes ? row.blocks : 0;
    if (blocks >= MAX_STOP_BLOCKS) return null;
    this.rows.set(orchestratorId, { wakes, blocks: blocks + 1 });
    return pending.text;
  }
}
