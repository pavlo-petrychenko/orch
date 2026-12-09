/** Randomness as a seam, so a test decides which ids come out. */
export type Random = {
  /** A fresh RFC 4122 version 4 UUID: what `claude --session-id` accepts. */
  readonly uuid: () => string;
};
