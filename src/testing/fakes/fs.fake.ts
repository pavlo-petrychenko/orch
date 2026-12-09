import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import { parentDir } from "@/core/utils/paths.utils.ts";
import type { FileStat, FileSystem } from "@/gateways/fs/fs.typedefs.ts";

export type FsFake = FileSystem & {
  /** Every file by path, for assertions. */
  readonly files: ReadonlyMap<string, string>;
};

function notFound(path: string): Error {
  return new Error(`ENOENT: no such file or directory, '${path}'`);
}

/** An in-memory `FileSystem`. Directories exist implicitly as the parents of files,
 * plus any made with `mkdir`. */
export function makeFsFake(): FsFake {
  const files = new Map<string, string>();
  const directories = new Set<string>(["/"]);
  const links = new Map<string, string>();

  const isDirectory = (path: string): boolean =>
    directories.has(path) ||
    [...files.keys()].some((file) => file.startsWith(`${path}/`));

  const stat = (path: AbsPath): Promise<FileStat> => {
    const contents = files.get(path);
    if (contents !== undefined) {
      return Promise.resolve({
        mtimeMs: 0,
        size: contents.length,
        isDirectory: false,
        isFile: true,
      });
    }
    if (isDirectory(path)) {
      return Promise.resolve({ mtimeMs: 0, size: 0, isDirectory: true, isFile: false });
    }
    return Promise.reject(notFound(path));
  };

  return {
    files,
    readFile: (path) => {
      const contents = files.get(path);
      return contents === undefined
        ? Promise.reject(notFound(path))
        : Promise.resolve(contents);
    },
    writeFile: (path, contents) => {
      files.set(path, contents);
      directories.add(parentDir(path));
      return Promise.resolve();
    },
    writeExclusive: (path, contents) => {
      if (files.has(path)) return Promise.resolve(false);
      files.set(path, contents);
      directories.add(parentDir(path));
      return Promise.resolve(true);
    },
    appendFile: (path, contents) => {
      files.set(path, `${files.get(path) ?? ""}${contents}`);
      return Promise.resolve();
    },
    readDir: (path) => {
      const prefix = `${path === "/" ? "" : path}/`;
      const names = new Set<string>();
      const noteChild = (entry: string): void => {
        if (!entry.startsWith(prefix)) return;
        const name = entry.slice(prefix.length).split("/")[0];
        if (name !== undefined && name !== "") names.add(name);
      };
      for (const entry of files.keys()) noteChild(entry);
      for (const entry of directories) noteChild(entry);
      return Promise.resolve([...names].toSorted());
    },
    stat,
    exists: async (path) => files.has(path) || links.has(path) || isDirectory(path),
    mkdir: (path) => {
      directories.add(path);
      return Promise.resolve();
    },
    remove: (path) => {
      files.delete(path);
      links.delete(path);
      for (const file of files.keys()) {
        if (file.startsWith(`${path}/`)) files.delete(file);
      }
      directories.delete(path);
      return Promise.resolve();
    },
    rename: (from, to) => {
      const contents = files.get(from);
      if (contents === undefined) return Promise.reject(notFound(from));
      files.delete(from);
      files.set(to, contents);
      return Promise.resolve();
    },
    chmod: () => Promise.resolve(),
    symlink: (target, path) => {
      if (files.has(path) || links.has(path) || isDirectory(path)) {
        return Promise.reject(new Error(`EEXIST: file already exists, '${path}'`));
      }
      links.set(path, target);
      directories.add(parentDir(path));
      return Promise.resolve();
    },
    readLink: (path) => Promise.resolve(links.get(path) ?? null),
  };
}
