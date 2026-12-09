import { homedir } from "node:os";

import type { Result } from "@/core/types/result.typedefs.ts";

import { COMMAND_NOT_FOUND_EXIT_CODE, EMBEDDED_ROOT } from "./process.constants.ts";
import type {
  Proc,
  ProcResult,
  ProcRunOptions,
  SpawnedChild,
  TerminationSignal,
} from "./process.typedefs.ts";

const NO_SUCH_PROCESS = "ESRCH";

/** Folders where user tools live. launchd starts orchd with a PATH that has none of them. */
const TOOL_FOLDERS = [".local/bin", ".bun/bin", ".cargo/bin"];
const SYSTEM_TOOL_FOLDERS = ["/opt/homebrew/bin", "/usr/local/bin"];

/** The absolute path of `command`: itself when it has a slash, else the first executable
 * on `PATH`, then in the usual tool folders under `home`. Null when none is found. */
export function locateCommand(
  command: string,
  pathEnv: string | undefined,
  home: string,
): string | null {
  if (command.includes("/")) return command;
  const folders = [
    ...(pathEnv ?? "").split(":").filter((folder) => folder !== ""),
    ...TOOL_FOLDERS.map((folder) => `${home}/${folder}`),
    ...SYSTEM_TOOL_FOLDERS,
  ];
  return Bun.which(command, { PATH: folders.join(":") });
}

/** The real `Proc`, over `Bun.spawn` and `process`. */
export class ProcAdapter implements Proc {
  async run(
    command: string,
    args: readonly string[],
    options: ProcRunOptions,
  ): Promise<ProcResult> {
    const spawnOptions: Bun.SpawnOptions.OptionsObject<
      "ignore" | "pipe",
      "pipe",
      "pipe"
    > = {
      stdin: options.input === undefined ? "ignore" : "pipe",
      stdout: "pipe",
      stderr: "pipe",
    };
    if (options.cwd !== undefined) spawnOptions.cwd = options.cwd;
    if (options.env !== undefined) spawnOptions.env = { ...process.env, ...options.env };

    let child: Bun.Subprocess<"ignore" | "pipe", "pipe", "pipe">;
    try {
      child = Bun.spawn([command, ...args], spawnOptions);
    } catch (spawnError) {
      return {
        stdout: "",
        stderr: spawnError instanceof Error ? spawnError.message : String(spawnError),
        exitCode: COMMAND_NOT_FOUND_EXIT_CODE,
      };
    }

    if (options.input !== undefined && child.stdin !== undefined) {
      child.stdin.write(options.input);
      await child.stdin.end();
    }
    const timeoutHandle =
      options.timeoutMs === undefined
        ? null
        : setTimeout(() => child.kill(), options.timeoutMs);

    const [stdout, stderr, exitCode] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);
    if (timeoutHandle !== null) clearTimeout(timeoutHandle);

    if (options.timeoutMs !== undefined && child.signalCode !== null) {
      throw new Error(`process timed out after ${options.timeoutMs}ms: ${command}`);
    }
    return { stdout, stderr, exitCode };
  }

  spawn(command: string, args: readonly string[]): Result<SpawnedChild, string> {
    try {
      const child = Bun.spawn([command, ...args], {
        stdin: "ignore",
        stdout: "ignore",
        stderr: "ignore",
      });
      return {
        ok: true,
        value: { pid: child.pid, kill: () => child.kill(), exited: child.exited },
      };
    } catch (spawnError) {
      return {
        ok: false,
        error: spawnError instanceof Error ? spawnError.message : String(spawnError),
      };
    }
  }

  locate(command: string): string | null {
    return locateCommand(command, process.env["PATH"], homedir());
  }

  selfCommand(): readonly string[] {
    // A compiled binary runs its entry from Bun's embedded file system.
    return Bun.main.startsWith(EMBEDDED_ROOT)
      ? [process.execPath]
      : [process.execPath, Bun.main];
  }

  currentPid(): number {
    return process.pid;
  }

  isAlive(pid: number): boolean {
    try {
      process.kill(pid, 0);
      return true;
    } catch (error) {
      return !(
        error instanceof Error &&
        "code" in error &&
        error.code === NO_SUCH_PROCESS
      );
    }
  }

  uptimeMs(): number {
    return Math.round(process.uptime() * 1000);
  }

  onTerminate(): Promise<TerminationSignal> {
    return new Promise((resolve) => {
      process.once("SIGINT", () => resolve("SIGINT"));
      process.once("SIGTERM", () => resolve("SIGTERM"));
    });
  }
}
