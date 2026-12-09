import { Service } from "@/core/base/service.base.ts";
import { binaryFromInstallRecord } from "@/modules/wakes/utils/orchBinary.utils.ts";

const SAFE_WORD = /^[\w@%+=:,./-]+$/;

function quote(word: string): string {
  return SAFE_WORD.test(word) ? word : `'${word.replaceAll("'", `'\\''`)}'`;
}

/** The shell command that starts orch, by absolute path, for text typed into a session
 * that has no orch tools: it is the binary `orch install` recorded in its hooks, so it
 * is the one Claude Code already runs; with no install record, the daemon's own binary.
 * One instance per daemon (`makeShared`). The record is read from a file, so a caller
 * that cannot wait gets the last answer (`command`), and one that can keeps it fresh
 * (`refresh`). */
export class OrchCommandService extends Service {
  private known: string | null = null;

  /** The command as last read, or the daemon's own binary before any read. */
  command(): string {
    return this.known ?? this.own();
  }

  async refresh(): Promise<string> {
    try {
      const recorded = binaryFromInstallRecord(
        await this.gateways.fs.readFile(this.ctx.paths.installRecord),
      );
      this.known = recorded ?? this.own();
    } catch {
      // No record, or an unreadable one: the daemon's own binary is the next best.
      this.known = this.own();
    }
    return this.known;
  }

  private own(): string {
    return this.gateways.proc.selfCommand().map(quote).join(" ");
  }
}
