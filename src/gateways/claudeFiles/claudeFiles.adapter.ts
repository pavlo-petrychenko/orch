import * as nodeFs from "node:fs/promises";

import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { joinAbs, parentDir } from "@/core/utils/paths.utils.ts";

import type {
  ClaudeFiles,
  ClaudeFilesError,
  ClaudeSession,
  TranscriptFile,
} from "./claudeFiles.typedefs.ts";

const JSONL = ".jsonl";
const SUBAGENTS_DIR = "subagents";

function failure(error: Error | string): Result<never, ClaudeFilesError> {
  return {
    ok: false,
    error: { message: error instanceof Error ? error.message : error },
  };
}

function isMissing(error: Error): boolean {
  return "code" in error && error.code === "ENOENT";
}

/** `/private/tmp/x.y` is stored under `~/.claude/projects/-private-tmp-x-y`. */
export function projectDirName(cwd: string): string {
  return cwd.replaceAll(/[/.]/g, "-");
}

/** The real `ClaudeFiles`, reading `~/.claude/projects` under the given home. */
export class ClaudeFilesAdapter implements ClaudeFiles {
  constructor(private readonly home: AbsPath) {}

  async sessionTranscripts(
    transcriptPath: AbsPath,
    maxAgeMs: number,
  ): Promise<Result<readonly TranscriptFile[], ClaudeFilesError>> {
    try {
      const base = transcriptPath.endsWith(JSONL)
        ? transcriptPath.slice(0, -JSONL.length)
        : transcriptPath;
      const subagents = joinAbs(
        parentDir(transcriptPath),
        base.slice(base.lastIndexOf("/") + 1),
        SUBAGENTS_DIR,
      );
      const names = await nodeFs.readdir(subagents).catch(() => []);
      const paths = [
        transcriptPath,
        ...names
          .filter((name) => name.endsWith(JSONL))
          .map((name) => joinAbs(subagents, name)),
      ];
      const files = await Promise.all(paths.map((path) => this.recent(path, maxAgeMs)));
      return { ok: true, value: files.flatMap((file) => (file === null ? [] : [file])) };
    } catch (error) {
      return failure(error instanceof Error ? error : String(error));
    }
  }

  async sessionTranscript(
    cwd: AbsPath,
    sessionId: string,
  ): Promise<Result<AbsPath | null, ClaudeFilesError>> {
    const path = joinAbs(this.projectDir(cwd), `${sessionId}${JSONL}`);
    try {
      await nodeFs.stat(path);
      return { ok: true, value: path };
    } catch (error) {
      if (error instanceof Error && isMissing(error)) return { ok: true, value: null };
      return failure(error instanceof Error ? error : String(error));
    }
  }

  async latestSession(
    cwd: AbsPath,
  ): Promise<Result<ClaudeSession | null, ClaudeFilesError>> {
    const dir = this.projectDir(cwd);
    try {
      const names = (await nodeFs.readdir(dir)).filter((name) => name.endsWith(JSONL));
      const sessions = await Promise.all(
        names.map(async (name) => {
          const transcriptPath = joinAbs(dir, name);
          const stat = await nodeFs.stat(transcriptPath);
          return {
            sessionId: name.slice(0, -JSONL.length),
            transcriptPath,
            modifiedAtMs: stat.mtimeMs,
          };
        }),
      );
      const newest = sessions.toSorted((a, b) => b.modifiedAtMs - a.modifiedAtMs)[0];
      return { ok: true, value: newest ?? null };
    } catch (error) {
      if (error instanceof Error && isMissing(error)) return { ok: true, value: null };
      return failure(error instanceof Error ? error : String(error));
    }
  }

  async readTranscriptTail(
    transcriptPath: AbsPath,
    maxBytes: number,
  ): Promise<Result<string, ClaudeFilesError>> {
    try {
      const text = await nodeFs.readFile(transcriptPath, "utf-8");
      return { ok: true, value: text.slice(-maxBytes) };
    } catch (error) {
      return failure(error instanceof Error ? error : String(error));
    }
  }

  async archiveTranscript(
    transcriptPath: AbsPath,
    destination: AbsPath,
  ): Promise<Result<void, ClaudeFilesError>> {
    try {
      await nodeFs.mkdir(parentDir(destination), { recursive: true });
      await nodeFs.copyFile(transcriptPath, destination);
      return { ok: true, value: undefined };
    } catch (error) {
      return failure(error instanceof Error ? error : String(error));
    }
  }

  private projectDir(cwd: AbsPath): AbsPath {
    return joinAbs(this.home, ".claude", "projects", projectDirName(cwd));
  }

  private async recent(path: AbsPath, maxAgeMs: number): Promise<TranscriptFile | null> {
    try {
      const stat = await nodeFs.stat(path);
      if (Date.now() - stat.mtimeMs > maxAgeMs) return null;
      return {
        path,
        text: await nodeFs.readFile(path, "utf-8"),
        modifiedAtMs: stat.mtimeMs,
      };
    } catch (error) {
      if (error instanceof Error && isMissing(error)) return null;
      throw error;
    }
  }
}
