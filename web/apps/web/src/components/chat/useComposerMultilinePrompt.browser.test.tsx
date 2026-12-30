import { expect, it } from "vite-plus/test";

import { render } from "../../../test/render";
import { useComposerMultilinePrompt } from "./useComposerMultilinePrompt";

const WORD = "win screens also need to be worked on ";
const frames = async (count: number) => {
  // oxlint-disable-next-line t3code/no-frame-waits-in-browser-tests -- the loop under test turns once per frame, and nothing shows when it does not turn
  for (let i = 0; i < count; i++) await new Promise((resolve) => requestAnimationFrame(resolve));
};

/** The message box of the theme: buttons beside one line of text, or below it once it wraps. */
function Box({ leading, gutter }: { readonly leading: number; readonly gutter: number }) {
  const [multiline, observe] = useComposerMultilinePrompt();
  const style = multiline
    ? { gridArea: "1/1/2/-1", padding: "12px 0 44px", "--composer-inline-gutter": `${gutter}px` }
    : { gridArea: "1/2", padding: "14px 8px 14px 6px" };
  return (
    <div style={{ display: "grid", gridTemplateColumns: "auto minmax(0, 1fr) auto", width: 500 }}>
      <div
        ref={observe}
        data-testid="body"
        data-multiline={multiline || undefined}
        style={{ minWidth: 0, ...style }}
      >
        <div data-testid="composer-editor" style={{ font: "14px/20px sans-serif" }}>
          <p data-testid="text" style={{ margin: 0, whiteSpace: "pre-wrap" }} />
        </div>
      </div>
      <div data-chat-composer-footer style={{ display: "contents" }}>
        <div style={{ gridArea: "1/1", width: leading, height: 32, marginLeft: 4 }} />
        <div
          data-chat-composer-actions
          style={{ gridArea: "1/3", width: 64, height: 32, marginRight: 14 }}
        />
      </div>
    </div>
  );
}

it.each([
  ["one button before the text", 32, 68, 2],
  ["two buttons before the text", 66, 68, 2],
  // Finds out once that the sum of the theme is wrong: there, back and there again.
  ["a theme that counts too little space", 66, 10, 4],
])("never keeps switching its shape: %s", async (_, leading, gutter, most) => {
  await using screen = await render(<Box leading={leading} gutter={gutter} />, { router: false });
  const find = (id: string) => screen.container.querySelector(`[data-testid="${id}"]`)!;
  let changes = 0;
  const watcher = new MutationObserver((records) => (changes += records.length));
  watcher.observe(find("body"), { attributeFilter: ["data-multiline"] });
  const text = WORD.repeat(3).slice(0, 90);
  const lengths = Array.from({ length: text.length }, (_, index) => index + 1);
  for (const length of [...lengths, ...lengths.toReversed()]) {
    find("text").textContent = text.slice(0, length);
    await frames(6);
  }
  expect(changes).toBeLessThanOrEqual(most);
  expect(find("body").hasAttribute("data-multiline")).toBe(false);
  find("text").textContent = text;
  await frames(6);
  expect(find("body").hasAttribute("data-multiline")).toBe(true);
  watcher.disconnect();
});
