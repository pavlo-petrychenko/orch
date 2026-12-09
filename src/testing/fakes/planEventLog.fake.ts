import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import type { PlanEventLog } from "@/gateways/planEventLog/planEventLog.typedefs.ts";

export type PlanEventLogFake = PlanEventLog & {
  /** Appends text as the writer would, and tells the watchers. */
  readonly append: (path: AbsPath, text: string) => void;
  /** Replaces the file with other content: the same size or smaller is a truncation,
   * and `newFile` also gives it another identity, as a rotation does. */
  readonly replace: (path: AbsPath, text: string, newFile?: boolean) => void;
  readonly remove: (path: AbsPath) => void;
  readonly watchers: () => number;
};

type Stored = { text: string; id: number };

/** A `PlanEventLog` over strings in memory. Offsets count characters, which is bytes for
 * the ASCII a test writes. */
export function makePlanEventLogFake(): PlanEventLogFake {
  const files = new Map<string, Stored>();
  const listeners = new Set<{ readonly path: string; readonly onChange: () => void }>();
  let nextId = 1;
  const notify = (path: string): void => {
    for (const listener of listeners) if (listener.path === path) listener.onChange();
  };
  return {
    read: (path, fromOffset) => {
      const file = files.get(path);
      if (file === undefined) return Promise.resolve({ ok: true, value: null });
      return Promise.resolve({
        ok: true,
        value: {
          fileId: `fake:${file.id}`,
          size: file.text.length,
          text: file.text.slice(Math.min(fromOffset, file.text.length)),
        },
      });
    },
    watch: (path, onChange) => {
      const listener = { path, onChange };
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    append: (path, text) => {
      const file = files.get(path) ?? { text: "", id: nextId++ };
      files.set(path, { ...file, text: file.text + text });
      notify(path);
    },
    replace: (path, text, newFile = false) => {
      const id = newFile ? nextId++ : (files.get(path)?.id ?? nextId++);
      files.set(path, { text, id });
      notify(path);
    },
    remove: (path) => {
      files.delete(path);
      notify(path);
    },
    watchers: () => listeners.size,
  };
}
