import { describe, expect, it } from "vite-plus/test";

import { groupLongCode, LONG_CODE_LINES } from "./longCode";

const highlighted = (
  count: number,
  line = (index: number) => `<span>const a${index} = 1;</span>`,
) =>
  `<pre class="shiki" tabindex="0"><code>${Array.from({ length: count }, (_, index) => `<span class="line">${line(index)}</span>`).join("\n")}</code></pre>`;
const withoutGroups = (html: string) =>
  html.replaceAll(
    /<span class="line-group"[^>]*>([\s\S]*?<\/span>\n?)<\/span>(?=<span class="line-group"|<\/code>)/g,
    "$1",
  );

describe("long code in groups", () => {
  it("leaves short code and other html as it is", () => {
    expect(groupLongCode(highlighted(LONG_CODE_LINES - 1))).toBe(highlighted(LONG_CODE_LINES - 1));
    const other = `<p>${"\n".repeat(500)}</p>`;
    expect(groupLongCode(other)).toBe(other);
  });

  it.each([LONG_CODE_LINES, 201, 240, 241, 5000])(
    "keeps every line and break of %i lines",
    (count) => {
      const html = highlighted(count);
      const grouped = groupLongCode(html);
      expect(grouped.match(/line-group/g)).toHaveLength(Math.ceil(count / 40));
      expect(withoutGroups(grouped)).toBe(html);
    },
  );

  it("keeps empty lines and signs that look like html", () => {
    const html = highlighted(400, (index) =>
      index % 3 ? "" : "<span>&#x3C;/code>&#x3C;/pre></span>",
    );
    expect(withoutGroups(groupLongCode(html))).toBe(html);
  });
});
