/** A branded absolute, normalized filesystem path. The brand makes "did I resolve
 * this?" a compile error: only `paths.utils.ts` produces one. */
export type AbsPath = string & { readonly __absPath: unique symbol };

/** Everything orch keeps under its home folder, resolved once. */
export type OrchPaths = {
  readonly home: AbsPath;
  readonly config: AbsPath;
  readonly socket: AbsPath;
  readonly lock: AbsPath;
  readonly db: AbsPath;
  readonly log: AbsPath;
  readonly spool: AbsPath;
  /** Content-addressed PNGs, `<sha16>.png`, shared with the UI. */
  readonly images: AbsPath;
  /** What the UI reads: `board.json` and `events/<id>.json`. */
  readonly ui: AbsPath;
  /** Backups and written copies of the files `orch install` changed. */
  readonly install: AbsPath;
  /** What `orch install` added, so `--remove` takes out exactly that. */
  readonly installRecord: AbsPath;
};
