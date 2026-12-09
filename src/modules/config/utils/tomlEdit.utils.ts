import { stringify } from "smol-toml";

import type { JsonValue } from "@/core/types/json.typedefs.ts";

const HEADER = /^\s*\[([^\]]+)\]\s*(?:#.*)?$/;

function escapeRegExp(text: string): string {
  return text.replaceAll(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** One value as TOML, the right-hand side of `key = ...`. */
export function tomlValue(value: JsonValue): string {
  const line = stringify({ v: value }).trim();
  return line.slice(line.indexOf("=") + 1).trim();
}

/** Sets (or, with null, removes) one `key = value` line in `[section]`, leaving every
 * other line, comments included, as it was. A missing section is appended. The caller
 * re-parses the result, since a hand-written multi-line value can defeat a line edit. */
export function setTomlKey(
  text: string,
  section: string,
  key: string,
  value: JsonValue,
): string {
  const lines = text === "" ? [] : text.replace(/\n$/, "").split("\n");
  const start = lines.findIndex((line) => HEADER.exec(line)?.[1]?.trim() === section);
  const assignment = value === null ? null : `${key} = ${tomlValue(value)}`;
  if (start === -1) {
    if (assignment === null) return text;
    const prefix = lines.length === 0 ? "" : `${lines.join("\n").trimEnd()}\n\n`;
    return `${prefix}[${section}]\n${assignment}\n`;
  }
  const after = lines.slice(start + 1).findIndex((line) => HEADER.test(line));
  const end = after === -1 ? lines.length : start + 1 + after;
  const keyLine = new RegExp(`^(\\s*)${escapeRegExp(key)}\\s*=`);
  const existing = lines.findIndex(
    (line, index) => index > start && index < end && keyLine.test(line),
  );
  const next = [...lines];
  if (existing !== -1) {
    const indent = keyLine.exec(next[existing] ?? "")?.[1] ?? "";
    if (assignment === null) next.splice(existing, 1);
    else next[existing] = `${indent}${assignment}`;
  } else if (assignment !== null) {
    let insertAt = end;
    while (insertAt > start + 1 && (next[insertAt - 1] ?? "").trim() === "")
      insertAt -= 1;
    next.splice(insertAt, 0, assignment);
  }
  return `${next.join("\n")}\n`;
}
