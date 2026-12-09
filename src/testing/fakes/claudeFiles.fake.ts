import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import type {
  ClaudeFiles,
  ClaudeSession,
  TranscriptFile,
} from "@/gateways/claudeFiles/claudeFiles.typedefs.ts";

export type ClaudeFilesFake = ClaudeFiles & {
  readonly setSession: (cwd: AbsPath, session: ClaudeSession, tail: string) => void;
  readonly archived: readonly { from: AbsPath; to: AbsPath }[];
  /** Makes `sessionTranscript(cwd, sessionId)` find this transcript. */
  readonly setTranscriptPath: (cwd: string, sessionId: string, path: AbsPath) => void;
  /** Serves these files for a session's transcript path. */
  readonly setTranscripts: (
    transcriptPath: string,
    files: readonly TranscriptFile[],
  ) => void;
};

/** A `ClaudeFiles` serving scripted sessions and transcript tails. */
export function makeClaudeFilesFake(): ClaudeFilesFake {
  const sessions = new Map<string, ClaudeSession>();
  const tails = new Map<string, string>();
  const archived: { from: AbsPath; to: AbsPath }[] = [];
  const transcripts = new Map<string, readonly TranscriptFile[]>();
  const paths = new Map<string, AbsPath>();
  return {
    archived,
    setTranscriptPath: (cwd, sessionId, path) =>
      void paths.set(`${cwd}|${sessionId}`, path),
    sessionTranscript: (cwd, sessionId) =>
      Promise.resolve({ ok: true, value: paths.get(`${cwd}|${sessionId}`) ?? null }),
    setTranscripts: (transcriptPath, files) =>
      void transcripts.set(transcriptPath, files),
    sessionTranscripts: (transcriptPath) =>
      Promise.resolve({ ok: true, value: transcripts.get(transcriptPath) ?? [] }),
    setSession: (cwd, session, tail) => {
      sessions.set(cwd, session);
      tails.set(session.transcriptPath, tail);
    },
    latestSession: (cwd) =>
      Promise.resolve({ ok: true, value: sessions.get(cwd) ?? null }),
    readTranscriptTail: (transcriptPath, maxBytes) => {
      const tail = tails.get(transcriptPath);
      return Promise.resolve(
        tail === undefined
          ? { ok: false, error: { message: `no transcript: ${transcriptPath}` } }
          : { ok: true, value: tail.slice(-maxBytes) },
      );
    },
    archiveTranscript: (from, to) => {
      archived.push({ from, to });
      return Promise.resolve({ ok: true, value: undefined });
    },
  };
}
