/** What a diagram compiler left behind: its exit code and what it said. */
export type CompilerRun = {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
};
