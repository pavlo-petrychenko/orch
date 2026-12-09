import { expect, test } from "bun:test";

import {
  isProductionFile,
  listSourceFiles,
  readSources,
} from "@/testing/utils/sourceTree.utils.ts";

/**
 * Comment lines stay at or below 8% of production lines. A comment-heavy codebase is
 * one where the code drifted from its documentation; the hard-won traps belong in the
 * root `CLAUDE.md`, not repeated beside every caller. The comments that exist say why,
 * never what.
 */
const MAX_COMMENT_SHARE = 0.08;

function isCommentLine(line: string): boolean {
  const trimmed = line.trim();
  return (
    trimmed.startsWith("//") ||
    trimmed.startsWith("/*") ||
    trimmed.startsWith("*") ||
    trimmed.startsWith("*/")
  );
}

test("comment lines stay at or below 8% of production lines", async () => {
  const paths = listSourceFiles().filter(isProductionFile);
  expect(paths.length).toBeGreaterThan(60);

  const lines = (await readSources(paths)).flatMap(({ text }) => text.split("\n"));
  const commentLines = lines.filter(isCommentLine).length;
  const totalLines = lines.length;

  expect(commentLines / totalLines).toBeLessThanOrEqual(MAX_COMMENT_SHARE);
});
