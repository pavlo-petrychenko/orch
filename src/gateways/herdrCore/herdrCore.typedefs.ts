import type { JsonValue } from "@/core/types/json.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";

/** `not_found`: no such terminal. `status_mismatch`: Herdr refused to type (the
 * program is blocked on a dialog). `unreachable`: no core answers on the socket. */
export type HerdrErrorKind =
  | "unreachable"
  | "not_found"
  | "status_mismatch"
  | "rpc"
  | "protocol";

export type HerdrError = { readonly kind: HerdrErrorKind; readonly message: string };

export type HerdrLabels = Readonly<Record<string, string>>;

/** The program's own status word. Claude Code reports `done` after every finished
 * turn and `idle` only at start or after an interrupt; `unknown` when it never said. */
export type HerdrStatusWord =
  | "idle"
  | "working"
  | "done"
  | "blocked"
  | "error"
  | "unknown";

/** One Herdr terminal. `statusKind` is what a `blocked` program said it waits on
 * (`permission`, `question`, `auth`), when it said. `statusMsg` is the program's own
 * words for the status ("1 MCP task still running"), when it said any. `space` is the Herdr space the
 * terminal sits in, from the labels Herdr sets itself; null when Herdr set none.
 * `claude` is true for a live terminal that runs Claude Code. */
export type HerdrTerminal = {
  readonly terminalId: string;
  readonly live: boolean;
  readonly status: HerdrStatusWord;
  readonly statusKind: string | null;
  readonly statusMsg: string | null;
  readonly turn: number | null;
  readonly labels: HerdrLabels;
  readonly createdMs: number | null;
  readonly space: HerdrSpace | null;
  readonly claude: boolean;
};

export type HerdrSpace = { readonly id: string; readonly name: string };

export type HerdrSendResult = {
  readonly turn: number;
  readonly status: string | null;
};

export type HerdrEvent = {
  readonly seq: number;
  readonly kind: string;
  readonly terminalId: string | null;
  readonly payload: JsonValue;
};

export type HerdrSubscription = { readonly close: () => void };

/** Claude Code's "trust this folder" dialog, as it shows on a fresh start in a folder
 * nobody trusted yet: the folder it asks about. */
export type TrustPrompt = { readonly folder: string };

/** Herdr's own JSON-RPC socket (`herdr-core`), the one `hc` talks to. `terminalSend`
 * never passes `if` or `force`: callers decide when a terminal is at rest. */
export type HerdrCore = {
  readonly discover: () => Promise<Result<JsonValue, HerdrError>>;
  readonly terminalGet: (
    terminalId: string,
  ) => Promise<Result<HerdrTerminal, HerdrError>>;
  readonly terminalSend: (
    terminalId: string,
    text: string,
  ) => Promise<Result<HerdrSendResult, HerdrError>>;
  readonly terminalLabel: (
    terminalId: string,
    labels: HerdrLabels,
  ) => Promise<Result<HerdrTerminal, HerdrError>>;
  /** The live terminals that carry all of `labels`. */
  readonly terminalList: (
    labels: HerdrLabels,
  ) => Promise<Result<readonly HerdrTerminal[], HerdrError>>;
  /** Ends the terminal's program: hangup, then terminate, then kill. */
  readonly terminalKill: (terminalId: string) => Promise<Result<void, HerdrError>>;
  /** The trust dialog on the terminal's screen, or null. orch's one screen read: a
   * dialog shown before any hook runs has no other signal. */
  readonly trustPrompt: (
    terminalId: string,
  ) => Promise<Result<TrustPrompt | null, HerdrError>>;
  /** Picks "Yes, I trust this folder" in the dialog that asks about `folder`; does
   * nothing (and says false) when the screen no longer shows that dialog. */
  readonly acceptTrust: (
    terminalId: string,
    folder: string,
  ) => Promise<Result<boolean, HerdrError>>;
  /** Streams events from terminals that carry all of `labels`. */
  readonly subscribe: (
    labels: HerdrLabels,
    onEvent: (event: HerdrEvent) => void,
  ) => Promise<Result<HerdrSubscription, HerdrError>>;
};
