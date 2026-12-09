import { InstalledHooksSchema } from "@/modules/wakes/schemas/installRecord.schema.ts";

/** The shell command that starts orch, read from the first hook `orch install`
 * recorded (`<orch> hook <Event>`); null when the text is no install record or holds
 * no hook. */
export function binaryFromInstallRecord(text: string): string | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  const record = InstalledHooksSchema.safeParse(raw);
  if (!record.success) return null;
  const hook = record.data.files.flatMap((file) => file.added.hooks)[0];
  if (hook === undefined) return null;
  const suffix = ` hook ${hook.event}`;
  return hook.command.endsWith(suffix) ? hook.command.slice(0, -suffix.length) : null;
}
