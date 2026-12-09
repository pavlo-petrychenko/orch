import type { Result } from "@/core/types/result.typedefs.ts";
import { err, ok } from "@/core/utils/result.utils.ts";
import type { KeysFile, UiKey } from "@/modules/install/schemas/uiInstall.schema.ts";

export function keysText(keys: KeysFile): string {
  return `${JSON.stringify(keys, null, 2)}\n`;
}

/** Adds orch's keys. A key already bound to the same action is left and not recorded;
 * a key bound to anything else is a clash, so the person's own binding is never replaced. */
export function withKeys(
  keys: KeysFile,
  wanted: readonly UiKey[],
): Result<{ readonly keys: KeysFile; readonly added: readonly UiKey[] }, string> {
  const clash = wanted.find((key) => {
    const bound = keys[key.section]?.[key.key];
    return bound !== undefined && bound !== key.action;
  });
  if (clash !== undefined) {
    const bound = JSON.stringify(keys[clash.section]?.[clash.key]);
    return err(`${clash.key} in "${clash.section}" is already ${bound}`);
  }
  const added = wanted.filter((key) => keys[key.section]?.[key.key] === undefined);
  const next = added.reduce<KeysFile>(
    (acc, key) =>
      Object.assign({}, acc, {
        [key.section]: Object.assign({}, acc[key.section], { [key.key]: key.action }),
      }),
    keys,
  );
  return ok({ keys: next, added });
}

/** Takes out the keys orch added that still do what orch set; a section left empty goes. */
export function withoutKeys(keys: KeysFile, added: readonly UiKey[]): KeysFile {
  return added.reduce<KeysFile>((acc, key) => {
    const section = acc[key.section];
    if (section === undefined || section[key.key] !== key.action) return acc;
    const rest = Object.fromEntries(
      Object.entries(section).filter(([name]) => name !== key.key),
    );
    const sections = Object.entries(acc).filter(([name]) => name !== key.section);
    return Object.fromEntries(
      Object.keys(rest).length === 0 ? sections : [...sections, [key.section, rest]],
    );
  }, keys);
}
