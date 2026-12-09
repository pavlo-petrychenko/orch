import type { HerdrLabels } from "@/gateways/herdrCore/herdrCore.typedefs.ts";
import type { SessionMode } from "@/modules/agents/utils/launchArgv.utils.ts";
import type { Launch } from "@/modules/journal/index.ts";

/** What a terminal is to orch: an orchestrator's own, an agent's, or (absent) nothing. */
export type Owner =
  | { readonly role: "orchestrator"; readonly orchestratorId: string }
  | {
      readonly role: "agent";
      readonly agentId: string;
      readonly orchestratorId: string;
    };

/** One session to start in a new Herdr space. */
export type SessionSpec = {
  readonly spaceName: string;
  readonly launch: Launch;
  readonly session: SessionMode;
  readonly task: string | null;
  readonly labels: HerdrLabels;
  /** Where orch may answer a trust dialog: the workspace and orch's own home; scope
   * repos too for an orchestrator, since a person named them. */
  readonly trustRoots: readonly string[];
};

export type StartedSession = {
  readonly terminalId: string;
  readonly spaceId: string;
  readonly argv: readonly string[];
};
