import * as nodeFs from "node:fs/promises";

import type { AbsPath } from "@/core/types/paths.typedefs.ts";

import type { FileStat, FileSystem } from "./fs.typedefs.ts";

const FILE_EXISTS = "EEXIST";

/** The real `FileSystem`, over `node:fs/promises`. */
export class FsAdapter implements FileSystem {
  readFile(path: AbsPath): Promise<string> {
    return nodeFs.readFile(path, "utf-8");
  }

  writeFile(path: AbsPath, contents: string): Promise<void> {
    return nodeFs.writeFile(path, contents, "utf-8");
  }

  async writeExclusive(path: AbsPath, contents: string): Promise<boolean> {
    try {
      await nodeFs.writeFile(path, contents, { encoding: "utf-8", flag: "wx" });
      return true;
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === FILE_EXISTS) {
        return false;
      }
      throw error;
    }
  }

  appendFile(path: AbsPath, contents: string): Promise<void> {
    return nodeFs.appendFile(path, contents, "utf-8");
  }

  readDir(path: AbsPath): Promise<readonly string[]> {
    return nodeFs.readdir(path);
  }

  async stat(path: AbsPath): Promise<FileStat> {
    const stats = await nodeFs.stat(path);
    return {
      mtimeMs: stats.mtimeMs,
      size: stats.size,
      isDirectory: stats.isDirectory(),
      isFile: stats.isFile(),
    };
  }

  async exists(path: AbsPath): Promise<boolean> {
    try {
      await nodeFs.access(path);
      return true;
    } catch {
      return false;
    }
  }

  async mkdir(path: AbsPath): Promise<void> {
    await nodeFs.mkdir(path, { recursive: true });
  }

  async remove(path: AbsPath): Promise<void> {
    await nodeFs.rm(path, { recursive: true, force: true });
  }

  rename(from: AbsPath, to: AbsPath): Promise<void> {
    return nodeFs.rename(from, to);
  }

  chmod(path: AbsPath, mode: number): Promise<void> {
    return nodeFs.chmod(path, mode);
  }

  symlink(target: AbsPath, path: AbsPath): Promise<void> {
    return nodeFs.symlink(target, path);
  }

  async readLink(path: AbsPath): Promise<string | null> {
    try {
      return await nodeFs.readlink(path);
    } catch {
      return null;
    }
  }
}
