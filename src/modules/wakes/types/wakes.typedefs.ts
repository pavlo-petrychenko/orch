export type RaisedWake = {
  readonly wakeId: string;
  readonly duplicate: boolean;
};

/** Open wakes of an orchestrator, as one message: what the Stop gate returns as its
 * block reason. */
export type PendingWakes = {
  readonly wakeIds: readonly string[];
  readonly text: string;
};

export type AckedWakes = {
  readonly acked: readonly string[];
  readonly unknown: readonly string[];
};
