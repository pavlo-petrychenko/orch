import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";

export type ClaudeFilesError = { readonly message: string };

export type ClaudeSession = {
  readonly sessionId: string;
  readonly transcriptPath: AbsPath;
  readonly modifiedAtMs: number;
};

/** One transcript file of a session: the main one or a subagent's. */
export type TranscriptFile = {
  readonly path: AbsPath;
  readonly text: string;
  readonly modifiedAtMs: number;
};

/** Claude Code's own files under `~/.claude`: session transcripts. */
export type ClaudeFiles = {
  /** The session's transcript and its subagents' (`<session>/subagents/*.jsonl`), each
   * only if it changed within `maxAgeMs`; a missing file is simply left out. */
  readonly sessionTranscripts: (
    transcriptPath: AbsPath,
    maxAgeMs: number,
  ) => Promise<Result<readonly TranscriptFile[], ClaudeFilesError>>;
  /** Where the session started in `cwd` keeps its transcript, or null when there is
   * none yet: a session nobody spoke to has nothing to resume. */
  readonly sessionTranscript: (
    cwd: AbsPath,
    sessionId: string,
  ) => Promise<Result<AbsPath | null, ClaudeFilesError>>;
  /** The newest session transcript for a working directory, or null if it has none. */
  readonly latestSession: (
    cwd: AbsPath,
  ) => Promise<Result<ClaudeSession | null, ClaudeFilesError>>;
  readonly readTranscriptTail: (
    transcriptPath: AbsPath,
    maxBytes: number,
  ) => Promise<Result<string, ClaudeFilesError>>;
  /** Claude deletes transcripts after 30 days; a closed agent's is copied out first. */
  readonly archiveTranscript: (
    transcriptPath: AbsPath,
    destination: AbsPath,
  ) => Promise<Result<void, ClaudeFilesError>>;
};
