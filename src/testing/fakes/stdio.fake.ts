import type { Stdio } from "@/gateways/stdio/stdio.typedefs.ts";

export type StdioFake = Stdio & {
  readonly stdout: readonly string[];
  readonly stderr: readonly string[];
  readonly exitCodes: readonly number[];
};

/** A `Stdio` with scripted stdin that records writes and exits instead of performing
 * them: a real `exit` would end the whole test run. */
export function makeStdioFake(stdin = ""): StdioFake {
  const stdout: string[] = [];
  const stderr: string[] = [];
  const exitCodes: number[] = [];
  return {
    stdout,
    stderr,
    exitCodes,
    readStdin: () => Promise.resolve(stdin),
    write: (text) => void stdout.push(text),
    writeStderr: (text) => void stderr.push(text),
    exit: (code) => void exitCodes.push(code),
  };
}
