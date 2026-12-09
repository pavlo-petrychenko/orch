import type { JsonValue } from "@/core/types/json.typedefs.ts";

export type OutboxRow = {
  readonly id: string;
  readonly channel: string;
  readonly target: string;
  readonly payload: JsonValue;
  readonly attempts: number;
  readonly nextAt: number;
};

/** What a channel did with a group of rows. `defer` is "not now, no failure" (the
 * target is busy, the rate limit says wait); `retry` counts an attempt and backs off;
 * `fail` gives up; `drop` means the rows no longer need sending. */
export type ChannelOutcome =
  | { readonly kind: "sent" }
  | { readonly kind: "defer"; readonly untilMs: number }
  | {
      readonly kind: "retry";
      readonly error: string;
      readonly notBeforeMs: number | null;
    }
  | { readonly kind: "fail"; readonly error: string }
  | { readonly kind: "drop"; readonly reason: string };

/** What a channel did with a group: one outcome for all its rows, or `each` with one
 * outcome per row, in the order the rows came. */
export type ChannelResult =
  | ChannelOutcome
  | { readonly kind: "each"; readonly outcomes: readonly ChannelOutcome[] };

/** Delivers every due row of one (channel, target) at once, so a channel can send them
 * in order, or join them. */
export type ChannelHandler = {
  readonly deliver: (rows: readonly OutboxRow[]) => Promise<ChannelResult>;
};

export type ChannelHandlers = ReadonlyMap<string, ChannelHandler>;
