/** Process stdio as a seam: going through this port instead of `process.stdin`,
 * `console.log` or `process.exit` is what lets a command be tested with a fake stdin
 * and no real exit ending the test run. */
export type Stdio = {
  readonly readStdin: () => Promise<string>;
  readonly write: (text: string) => void;
  readonly writeStderr: (text: string) => void;
  readonly exit: (code: number) => void;
};
