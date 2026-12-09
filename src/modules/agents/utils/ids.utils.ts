/** `<prefix>-<base36 time>`, bumped by a millisecond until `taken` says no. Ids sort by
 * the time they are made and need no random source. */
export function newId(
  prefix: string,
  nowMs: number,
  taken: (id: string) => boolean,
): string {
  let at = nowMs;
  while (taken(`${prefix}-${at.toString(36)}`)) at += 1;
  return `${prefix}-${at.toString(36)}`;
}
