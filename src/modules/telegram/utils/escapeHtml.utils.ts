/** Escapes the three characters Telegram's HTML parse mode reserves. Quotes need no
 * escaping outside attributes, and orch writes none. */
export function escapeHtml(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}
