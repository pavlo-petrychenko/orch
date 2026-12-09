import { Service } from "@/core/base/service.base.ts";

export type PermissionWait = { readonly eventId: string; readonly toolName: string };

/** The permission prompts a hook is blocked on, one per terminal (a terminal shows one
 * prompt at a time). The hooks that follow a prompt answered in the terminal itself look
 * here, in memory, before they cost a database read. One instance per daemon
 * (`makeShared`). */
export class PermissionWaitsService extends Service {
  private readonly pending = new Map<string, PermissionWait>();

  begin(terminalId: string, wait: PermissionWait): void {
    this.pending.set(terminalId, wait);
  }

  /** Ends the wait it began; a later wait on the same terminal is left alone. */
  end(terminalId: string, eventId: string): void {
    if (this.pending.get(terminalId)?.eventId === eventId)
      this.pending.delete(terminalId);
  }

  pendingOf(terminalId: string): PermissionWait | null {
    return this.pending.get(terminalId) ?? null;
  }
}
