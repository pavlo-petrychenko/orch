/** Diagnostics for the fail-open invariant: hooks catch everything and exit 0, so a
 * broken orch would otherwise look the same as a quiet one. */
export type Logger = {
  readonly debug: (message: string) => void;
  readonly info: (message: string) => void;
  readonly warn: (message: string) => void;
  readonly error: (message: string) => void;
};
