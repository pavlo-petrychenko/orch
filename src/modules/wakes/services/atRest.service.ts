import { Service } from "@/core/base/service.base.ts";
import { ProjectionsRepository } from "@/modules/journal/index.ts";
import {
  BACKGROUND_TASKS_MSG,
  SENDABLE_STATUSES,
} from "@/modules/wakes/constants/wakes.constants.ts";

/** `busy` carries why, for the log and for the stuck-delivery wake. `unreachable` is
 * Herdr failing, which is worth a retry with backoff, not a deferral. */
export type RestCheck =
  | { readonly kind: "at_rest"; readonly terminalId: string }
  | { readonly kind: "busy"; readonly reason: string }
  | { readonly kind: "unreachable"; readonly error: string };

/** The one rule for "orch may type into this terminal now", for the `wake` channel and
 * the `deliver_message` channel alike: orch's last hook for it is `Stop` (no
 * `UserPromptSubmit` after it), and Herdr says `idle` or `done`, or says `working` only
 * because tasks in the background still run. A backgrounded MCP call keeps Herdr at
 * `working` for as long as it runs, while the session sits at an empty prompt and takes
 * typed text as a new turn. */
export class AtRestService extends Service {
  private readonly projections = this.makeRepository(ProjectionsRepository);

  async check(terminalId: string | null): Promise<RestCheck> {
    if (terminalId === null || terminalId === "") {
      return { kind: "busy", reason: "it has no terminal yet" };
    }
    const rest = this.projections.terminalRest(terminalId);
    if (rest?.state !== "at_rest") {
      return {
        kind: "busy",
        reason: `terminal ${terminalId} is in a turn (its last hook was not Stop)`,
      };
    }
    const terminal = await this.gateways.herdrCore.terminalGet(terminalId);
    if (!terminal.ok) {
      return terminal.error.kind === "not_found"
        ? { kind: "busy", reason: `terminal ${terminalId} is gone` }
        : { kind: "unreachable", error: terminal.error.message };
    }
    const { live, status, statusMsg } = terminal.value;
    if (!live) return { kind: "busy", reason: `terminal ${terminalId} is not live` };
    if (SENDABLE_STATUSES.includes(status)) return { kind: "at_rest", terminalId };
    if (status === "working" && BACKGROUND_TASKS_MSG.test(statusMsg ?? "")) {
      return { kind: "at_rest", terminalId };
    }
    const said = statusMsg === null ? "" : `: ${statusMsg}`;
    return { kind: "busy", reason: `Herdr shows ${terminalId} as ${status}${said}` };
  }
}
