import type {
  HerdrApp,
  SpaceHandle,
  SpaceSpec,
} from "@/gateways/herdrApp/herdrApp.typedefs.ts";
import type { HerdrStatusWord } from "@/gateways/herdrCore/herdrCore.typedefs.ts";

export type HerdrAppFake = HerdrApp & {
  readonly failNext: (message: string) => void;
  /** Makes every later `spaceClose` fail. */
  readonly failClose: (message: string) => void;
  readonly spaces: readonly SpaceSpec[];
  readonly closed: readonly string[];
  readonly layouts: readonly string[];
};

/** What a new space's terminal looks like to the Herdr core: a `HerdrCoreFake`'s
 * `setStatus`, so a terminal the app made is one the core knows. */
export type CoreLink = {
  readonly setStatus: (id: string, status: HerdrStatusWord) => void;
};

/** A `HerdrApp` that records every call and hands out sequential space and terminal
 * ids; `failNext` makes the next `spaceNew` fail. */
export function makeHerdrAppFake(core: CoreLink | null = null): HerdrAppFake {
  const spaces: SpaceSpec[] = [];
  const closed: string[] = [];
  const layouts: string[] = [];
  let failure: string | null = null;
  let closeFailure: string | null = null;
  return {
    failNext: (message) => {
      failure = message;
    },
    failClose: (message) => {
      closeFailure = message;
    },
    spaces,
    closed,
    layouts,
    spaceNew: (spec) => {
      if (failure !== null) {
        const message = failure;
        failure = null;
        return Promise.resolve({ ok: false, error: { message } });
      }
      spaces.push(spec);
      const handle: SpaceHandle = {
        spaceId: `space-${spaces.length}`,
        terminalId: `terminal-${spaces.length}`,
      };
      core?.setStatus(handle.terminalId, "idle");
      return Promise.resolve({ ok: true, value: handle });
    },
    spaceClose: (spaceId) => {
      if (closeFailure !== null) {
        return Promise.resolve({ ok: false, error: { message: closeFailure } });
      }
      closed.push(spaceId);
      return Promise.resolve({ ok: true, value: undefined });
    },
    layoutSwitch: (layout) => {
      layouts.push(layout);
      return Promise.resolve({ ok: true, value: undefined });
    },
  };
}
