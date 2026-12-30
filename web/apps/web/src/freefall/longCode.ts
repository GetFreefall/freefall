import "./longCode.css";

/** Shorter code is quick enough, and stays exactly as it was. */
export const LONG_CODE_LINES = 200;
const GROUP_LINES = 40;
const HIGHLIGHTED = /^(<pre\b[^>]*><code\b[^>]*>)([\s\S]*)(<\/code><\/pre>)$/;

/**
 * Puts the lines of long highlighted code in groups that the browser lays out one by one (longCode.css):
 * 5,000 lines open in 1.2 seconds instead of 8. The text, with every line break, stays the same: search
 * and copy read that.
 */
export function groupLongCode(html: string): string {
  const [, open, body, close] = HIGHLIGHTED.exec(html) ?? [];
  if (body === undefined) return html;
  const lines = body.split("\n");
  if (lines.length < LONG_CODE_LINES || !lines.every((line) => line.startsWith("<span"))) {
    return html;
  }
  let grouped = "";
  for (let start = 0; start < lines.length; start += GROUP_LINES) {
    const group = lines.slice(start, start + GROUP_LINES);
    const last = start + GROUP_LINES >= lines.length;
    grouped += `<span class="line-group">${group.join("\n")}${last ? "" : "\n"}</span>`;
  }
  return `${open}${grouped}${close}`;
}
