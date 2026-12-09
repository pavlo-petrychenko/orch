import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";

export type ProcResult = {
  readonly stdout: string;
  readonly stderr: string;
  readonly exitCode: number;
};

/** `env` is additive to the process environment, not a full replacement. */
export type ProcRunOptions = {
  readonly input?: string;
  readonly timeoutMs?: number;
  readonly cwd?: AbsPath;
  readonly env?: Readonly<Record<string, string>>;
};

export type TerminationSignal = "SIGINT" | "SIGTERM";

/** A long-lived child that is not awaited, such as `caffeinate`. */
export type SpawnedChild = {
  readonly pid: number;
  readonly kill: () => void;
  /** Resolves with the exit code once the child is gone, for any reason. */
  readonly exited: Promise<number>;
};

/** The seam between the codebase and child processes, signals and the current
 * process. A timeout rejects `run`; a missing binary is exit code 127, so every caller
 * treats it like any other non-zero exit. */
export type Proc = {
  readonly run: (
    command: string,
    args: readonly string[],
    options: ProcRunOptions,
  ) => Promise<ProcResult>;
  /** Starts a child with no stdio and returns at once; an error names why it could
   * not start. */
  readonly spawn: (
    command: string,
    args: readonly string[],
  ) => Result<SpawnedChild, string>;
  readonly currentPid: () => number;
  /** The argv that runs this same orch again: the compiled binary alone, or the
   * runtime and its entry script. Absolute paths. */
  readonly selfCommand: () => readonly string[];
  /** The absolute path of a command, looked up on this process's PATH and in the usual
   * tool folders (`~/.local/bin`, Homebrew). Null when it is nowhere. */
  readonly locate: (command: string) => string | null;
  /** True when a process with this pid exists, even one this user cannot signal. */
  readonly isAlive: (pid: number) => boolean;
  readonly uptimeMs: () => number;
  /** Resolves with the first SIGINT or SIGTERM this process receives. */
  readonly onTerminate: () => Promise<TerminationSignal>;
};
