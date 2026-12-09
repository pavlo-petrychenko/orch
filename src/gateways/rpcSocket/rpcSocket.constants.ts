export const LINE_DELIMITER = "\n";

/** A single message bigger than this closes the connection instead of growing a buffer
 * without bound. */
export const MAX_LINE_BYTES = 8 * 1024 * 1024;
