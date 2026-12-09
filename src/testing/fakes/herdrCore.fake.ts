import type {
  HerdrCore,
  HerdrError,
  HerdrEvent,
  HerdrLabels,
  HerdrStatusWord,
  HerdrTerminal,
  TrustPrompt,
} from "@/gateways/herdrCore/herdrCore.typedefs.ts";

export type HerdrSent = { readonly terminalId: string; readonly text: string };

export type HerdrCoreFake = HerdrCore & {
  readonly sent: readonly HerdrSent[];
  readonly labelled: readonly { terminalId: string; labels: HerdrLabels }[];
  readonly setStatus: (terminalId: string, status: HerdrStatusWord) => void;
  /** Adds or changes a terminal: a new one starts live, `done`, a Claude, in no space.
   * A `space` also sets the `herdr.space` label, as Herdr does. */
  readonly setTerminal: (terminalId: string, patch: Partial<HerdrTerminal>) => void;
  /** Makes the next send fail with this error. */
  readonly failNextSend: (error: HerdrError) => void;
  /** Pushes an event to every subscriber. */
  readonly emit: (event: HerdrEvent) => void;
  readonly killed: readonly string[];
  /** Shows the trust dialog for `folder` on a terminal's screen until accepted. */
  readonly showTrust: (terminalId: string, folder: string) => void;
  readonly trusted: readonly { terminalId: string; folder: string }[];
  /** Marks a terminal finished, as `hc kill` would. */
  readonly finish: (terminalId: string) => void;
  /** Forgets a terminal, as `hc rm` would: `terminal.get` then says `not_found`. */
  readonly remove: (terminalId: string) => void;
};

function missing(terminalId: string) {
  return Promise.resolve({
    ok: false as const,
    error: { kind: "not_found" as const, message: `no terminal "${terminalId}"` },
  });
}

/** A `HerdrCore` that records sends and labels, serves scripted statuses (a terminal
 * it was never told about is `not_found`) and fans out emitted events. */
export function makeHerdrCoreFake(): HerdrCoreFake {
  const sent: HerdrSent[] = [];
  const labelled: { terminalId: string; labels: HerdrLabels }[] = [];
  const terminals = new Map<string, HerdrTerminal>();
  const killed: string[] = [];
  const trustShown = new Map<string, TrustPrompt>();
  const trusted: { terminalId: string; folder: string }[] = [];
  const subscribers = new Set<(event: HerdrEvent) => void>();
  let sendFailure: HerdrError | null = null;

  const terminal = (terminalId: string): HerdrTerminal | null =>
    terminals.get(terminalId) ?? null;

  const setTerminal = (terminalId: string, patch: Partial<HerdrTerminal>): void => {
    const before = terminals.get(terminalId) ?? {
      terminalId,
      live: true,
      status: "done" as const,
      statusKind: null,
      statusMsg: null,
      turn: 1,
      labels: {},
      createdMs: terminals.size,
      space: null,
      claude: true,
    };
    const next = { ...before, ...patch };
    terminals.set(terminalId, {
      ...next,
      labels:
        next.space === null
          ? next.labels
          : { ...next.labels, "herdr.space": next.space.id },
    });
  };

  return {
    sent,
    labelled,
    killed,
    trusted,
    showTrust: (terminalId, folder) => void trustShown.set(terminalId, { folder }),
    finish: (terminalId) => setTerminal(terminalId, { live: false }),
    remove: (terminalId) => {
      terminals.delete(terminalId);
    },
    setStatus: (terminalId, status) => setTerminal(terminalId, { status }),
    setTerminal,
    failNextSend: (error) => {
      sendFailure = error;
    },
    emit: (event) => {
      for (const subscriber of subscribers) subscriber(event);
    },
    discover: () => Promise.resolve({ ok: true, value: { methods: [] } }),
    terminalGet: (terminalId) => {
      const found = terminal(terminalId);
      return found === null
        ? missing(terminalId)
        : Promise.resolve({ ok: true, value: found });
    },
    terminalList: (labels) =>
      Promise.resolve({
        ok: true,
        value: [...terminals.values()].filter(
          (candidate) =>
            candidate.live &&
            Object.entries(labels).every(
              ([key, value]) => candidate.labels[key] === value,
            ),
        ),
      }),
    terminalSend: (terminalId, text) => {
      if (sendFailure !== null) {
        const error = sendFailure;
        sendFailure = null;
        return Promise.resolve({ ok: false, error });
      }
      sent.push({ terminalId, text });
      return Promise.resolve({ ok: true, value: { turn: sent.length, status: "done" } });
    },
    terminalLabel: (terminalId, labels) => {
      labelled.push({ terminalId, labels });
      const found = terminal(terminalId);
      if (found === null) return missing(terminalId);
      const merged = Object.fromEntries(
        Object.entries({ ...found.labels, ...labels }).filter(
          ([, value]) => value !== "",
        ),
      );
      setTerminal(terminalId, { labels: merged });
      return Promise.resolve({ ok: true, value: terminal(terminalId) ?? found });
    },
    terminalKill: (terminalId) => {
      if (terminal(terminalId) === null) return missing(terminalId);
      killed.push(terminalId);
      setTerminal(terminalId, { live: false });
      return Promise.resolve({ ok: true, value: undefined });
    },
    trustPrompt: (terminalId) =>
      Promise.resolve({ ok: true, value: trustShown.get(terminalId) ?? null }),
    acceptTrust: (terminalId, folder) => {
      if (trustShown.get(terminalId)?.folder !== folder) {
        return Promise.resolve({ ok: true, value: false });
      }
      trustShown.delete(terminalId);
      trusted.push({ terminalId, folder });
      return Promise.resolve({ ok: true, value: true });
    },
    subscribe: (_labels, onEvent) => {
      subscribers.add(onEvent);
      return Promise.resolve({
        ok: true,
        value: { close: () => void subscribers.delete(onEvent) },
      });
    },
  };
}
