import { expect, test } from "bun:test";

import { escapeHtml } from "./escapeHtml.utils.ts";

test("escapes the three characters HTML parse mode reserves, ampersand first", () => {
  expect(escapeHtml('a < b && c > "d"')).toBe('a &lt; b &amp;&amp; c &gt; "d"');
  expect(escapeHtml("&lt;")).toBe("&amp;lt;");
});
