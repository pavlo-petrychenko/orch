import type { Stdio } from "./stdio.typedefs.ts";

/** The real `Stdio`. `exit` really ends the process: never build this adapter in a
 * test, use the fake. */
export class StdioAdapter implements Stdio {
  readStdin(): Promise<string> {
    return Bun.stdin.text();
  }

  write(text: string): void {
    process.stdout.write(`${text}\n`);
  }

  writeStderr(text: string): void {
    process.stderr.write(`${text}\n`);
  }

  exit(code: number): void {
    process.exit(code);
  }
}
