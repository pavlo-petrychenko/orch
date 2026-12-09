import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";

export type HerdrAppError = { readonly message: string };

export type SpaceFocus = "focus" | "background";

export type SpaceSpec = {
  readonly name: string;
  readonly folder: AbsPath;
  readonly argv: readonly string[];
  readonly task: string | null;
  readonly focus: SpaceFocus;
};

export type SpaceHandle = {
  readonly spaceId: string;
  readonly terminalId: string;
};

/** The Herdr window, driven through the `herdr-app do` CLI: spaces and layouts. Port
 * only. */
export type HerdrApp = {
  readonly spaceNew: (spec: SpaceSpec) => Promise<Result<SpaceHandle, HerdrAppError>>;
  readonly spaceClose: (spaceId: string) => Promise<Result<void, HerdrAppError>>;
  readonly layoutSwitch: (layout: string) => Promise<Result<void, HerdrAppError>>;
};
