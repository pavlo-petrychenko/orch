import { z } from "zod";

import { JsonRecordSchema } from "@/core/schemas/json.schema.ts";

/** `herdrHome` defaults to `$HERDR_APP_HOME`, else `~/.config/herdr-app`. */
export const UiInstallInputSchema = z.strictObject({
  herdrHome: z.string().min(1).nullable().default(null),
  binary: z.string().min(1).nullable().default(null),
  remove: z.boolean().default(false),
});

export const UiInstallOutputSchema = z.object({
  action: z.enum(["installed", "removed"]),
  herdrHome: z.string(),
  changes: z.array(z.string()),
});

const KeySchema = z.strictObject({
  section: z.string(),
  key: z.string(),
  action: z.string(),
});

/** `<ORCH_HOME>/ui-install.json`: every file with the hash orch wrote, the image link,
 * and the keys, so `--remove` takes out exactly that and keeps what the person changed. */
export const UiInstallRecordSchema = z.strictObject({
  version: z.literal(1),
  installedAt: z.number().int(),
  herdrHome: z.string(),
  files: z.array(z.strictObject({ path: z.string(), hash: z.string() })),
  link: z.strictObject({ path: z.string(), target: z.string() }),
  keys: z.strictObject({
    path: z.string(),
    backup: z.string().nullable(),
    written: z.string(),
    added: z.array(KeySchema),
  }),
});

export type UiInstallInput = z.infer<typeof UiInstallInputSchema>;
export type UiInstallOutput = z.infer<typeof UiInstallOutputSchema>;
export type UiInstallRecord = z.infer<typeof UiInstallRecordSchema>;
export type UiKey = z.infer<typeof KeySchema>;

/** Herdr's `keys.json`: sections of key to action. An action is a string or an object. */
export const KeysFileSchema = z.record(z.string(), JsonRecordSchema);
export type KeysFile = z.infer<typeof KeysFileSchema>;

/** The keys file as an object; null when it is not one orch can edit. */
export function parseKeysFile(text: string): KeysFile | null {
  try {
    const parsed = KeysFileSchema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
