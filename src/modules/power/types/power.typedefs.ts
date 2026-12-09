/** Whether any agent is doing work right now. The agents module provides the real
 * probe; until then the daemon passes one that always says no. */
export type ActivityProbe = {
  readonly isActive: () => boolean;
};

/** The running `caffeinate` child, as the process gateway hands it out. */
export type Caffeinate = {
  readonly pid: number;
  readonly kill: () => void;
  readonly exited: Promise<number>;
};
