export type RestState = "busy" | "at_rest";

/** The last of `UserPromptSubmit` (busy) or `Stop` (at rest) seen for a terminal. */
export type TerminalRest = {
  readonly terminalId: string;
  readonly state: RestState;
  readonly changedAt: number;
  readonly version: number;
};
