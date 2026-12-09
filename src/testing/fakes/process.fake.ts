import type {
  Proc,
  ProcResult,
  ProcRunOptions,
  SpawnedChild,
  TerminationSignal,
} from "@/gateways/process/process.typedefs.ts";

export type RecordedProcCall = {
  readonly command: string;
  readonly args: readonly string[];
  readonly options: ProcRunOptions;
};

export type FakeChild = {
  readonly command: string;
  readonly args: readonly string[];
  readonly pid: number;
  killed: boolean;
  readonly exit: (code: number) => void;
};

export type ProcFake = Proc & {
  /** Every child `spawn` started, running or not. */
  readonly children: readonly FakeChild[];
  /** Makes the next `spawn` fail with this message. */
  readonly failNextSpawn: (message: string) => void;
  readonly calls: readonly RecordedProcCall[];
  readonly enqueue: (result: ProcResult) => void;
  /** What `locate` finds, by command. */
  readonly located: Map<string, string>;
  /** Pids `isAlive` reports as running. */
  readonly alivePids: Set<number>;
  readonly setUptimeMs: (value: number) => void;
  /** Delivers a signal to whoever awaits `onTerminate`. */
  readonly terminate: (signal: TerminationSignal) => void;
};

const DEFAULT_RESULT: ProcResult = { stdout: "", stderr: "", exitCode: 0 };
export const FAKE_PID = 4242;
export const FAKE_SELF = "/opt/orch/bin/orch";

/** A `Proc` that records every `run`, returns scripted results and lets a test decide
 * which pids are alive and when a termination signal arrives. */
export function makeProcFake(pid = FAKE_PID): ProcFake {
  const calls: RecordedProcCall[] = [];
  const queue: ProcResult[] = [];
  const alivePids = new Set<number>([pid]);
  const located = new Map<string, string>();
  const waiters: ((signal: TerminationSignal) => void)[] = [];
  let uptimeMs = 0;
  const children: FakeChild[] = [];
  let spawnFailure: string | null = null;
  const spawn = (command: string, args: readonly string[]) => {
    if (spawnFailure !== null) {
      const error = spawnFailure;
      spawnFailure = null;
      return { ok: false as const, error };
    }
    const { promise: exited, resolve: exit } = Promise.withResolvers<number>();
    const child: FakeChild = {
      command,
      args,
      pid: 10_000 + children.length,
      killed: false,
      exit: (code) => exit(code),
    };
    children.push(child);
    const handle: SpawnedChild = {
      pid: child.pid,
      kill: () => {
        child.killed = true;
        exit(143);
      },
      exited,
    };
    return { ok: true as const, value: handle };
  };

  return {
    calls,
    children,
    failNextSpawn: (message) => {
      spawnFailure = message;
    },
    spawn,
    alivePids,
    enqueue: (result) => void queue.push(result),
    setUptimeMs: (value) => {
      uptimeMs = value;
    },
    terminate: (signal) => {
      for (const waiter of waiters.splice(0)) waiter(signal);
    },
    run: (command, args, options) => {
      calls.push({ command, args, options });
      return Promise.resolve(queue.shift() ?? DEFAULT_RESULT);
    },
    currentPid: () => pid,
    selfCommand: () => [FAKE_SELF],
    locate: (command) => located.get(command) ?? null,
    located,
    isAlive: (candidate) => alivePids.has(candidate),
    uptimeMs: () => uptimeMs,
    onTerminate: () => new Promise((resolve) => void waiters.push(resolve)),
  };
}
