import type { Launch } from "@/modules/journal/index.ts";

/** A session started new takes the id orch chose; one started again resumes it. */
export type SessionMode = {
  readonly kind: "new" | "resume";
  readonly sessionId: string;
};

/** The argv Herdr runs for a session. Herdr appends the first prompt (`task`) after it,
 * and `--add-dir` takes any number of values, so the flags end with `--`: without it
 * Claude Code reads the prompt as one more folder. Herdr's `space.new` has no env parameter, so the
 * env goes in front through `env`, sorted so the same spec always gives the same argv. */
export function launchArgv(launch: Launch, session: SessionMode): readonly string[] {
  const assignments = Object.entries(launch.env)
    .toSorted(([left], [right]) => left.localeCompare(right))
    .map(([name, value]) => `${name}=${value}`);
  const prefix = assignments.length === 0 ? [] : ["env", ...assignments];
  const flag = session.kind === "new" ? "--session-id" : "--resume";
  return [...prefix, ...launch.command, flag, session.sessionId, ...launch.flags, "--"];
}
