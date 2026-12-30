import { useRef, useState } from "react";
import { observeResize } from "../../lib/observeResize";

const EDITOR = '[data-testid="composer-editor"]';
const LEADING = "[data-chat-composer-footer] > :not([data-chat-composer-actions])";
/** `--composer-inline-gutter` of a theme counts one button of this width before the text. */
const LEADING_BUTTON = 32;

/** `missing`: how much less room one line turned out to have. `spare`: what the text leaves of it. */
function measureComposerMultilinePrompt(
  body: HTMLElement,
  missing: number,
): { readonly multiline: boolean; readonly spare: number } | null {
  const editor = body.querySelector<HTMLElement>(EDITOR);
  if (!editor || editor.clientWidth === 0) return null;

  const bodyStyle = getComputedStyle(body);
  const expandedWidth =
    body.clientWidth -
    Number.parseFloat(bodyStyle.paddingLeft) -
    Number.parseFloat(bodyStyle.paddingRight);
  const lineHeight = Number.parseFloat(getComputedStyle(editor).lineHeight);
  const range = document.createRange();
  // A full-width paragraph includes empty space. Measure its inline content when
  // the theme moves the actions below a wrapped prompt.
  const inlineGutter = Number.parseFloat(bodyStyle.getPropertyValue("--composer-inline-gutter"));
  const paragraph = editor.childElementCount === 1 ? editor.firstElementChild : null;
  if (Number.isFinite(inlineGutter) && paragraph?.tagName === "P") {
    range.selectNodeContents(paragraph);
    const bounds = range.getBoundingClientRect();
    const actions = body.parentElement?.querySelector<HTMLElement>("[data-chat-composer-actions]");
    const leading = body.parentElement?.querySelector<HTMLElement>(LEADING)?.offsetWidth ?? 0;
    const compactWidth =
      body.clientWidth - inlineGutter - (leading - LEADING_BUTTON) - (actions?.offsetWidth ?? 0);
    const spare = compactWidth - bounds.width;
    return { multiline: bounds.height > lineHeight + 1 || spare < missing, spare };
  }
  range.selectNodeContents(editor);
  const bounds = range.getBoundingClientRect();

  // Measure against expanded width to prevent inline actions oscillating collapse.
  const spare = expandedWidth + 1 - bounds.width;
  return { multiline: bounds.height > lineHeight + 1 || spare < 0, spare };
}

/** Whether the prompt wraps, and the ref callback that measures it on the composer body. */
export function useComposerMultilinePrompt(): readonly [
  boolean,
  (body: HTMLElement | null) => (() => void) | undefined,
] {
  const [isMultiline, setIsMultiline] = useState(false);
  const measuredMultiline = useRef(false);
  const missing = useRef(0);
  const wentBack = useRef<{ readonly at: string; readonly spare: number } | null>(null);
  const observeBody = (body: HTMLElement | null) => {
    if (!body) return;
    // Measuring reads layout, so one measurement per frame runs after all of the frame's DOM
    // writes instead of forcing a layout after each mutation.
    let frame: number | null = null;
    const measure = () => {
      if (frame !== null) return;
      frame = requestAnimationFrame(() => {
        frame = null;
        const measured = measureComposerMultilinePrompt(body, missing.current);
        if (measured === null || measured.multiline === measuredMultiline.current) return;
        const next = measured.multiline;
        // Whether one line fits is worked out in the other shape. If the same text then wraps after
        // all, that sum was wrong, and without learning from it the two would take turns forever.
        const at = `${body.parentElement?.clientWidth} ${body.querySelector(EDITOR)?.textContent ?? ""}`;
        if (!next) wentBack.current = { at, spare: measured.spare };
        else if (wentBack.current?.at === at) {
          missing.current = Math.max(missing.current, wentBack.current.spare + LEADING_BUTTON);
        }
        measuredMultiline.current = next;
        setIsMultiline(next);
      });
    };
    measure();
    const editor = body.querySelector<HTMLElement>(EDITOR);
    const actions = body.parentElement?.querySelector<HTMLElement>("[data-chat-composer-actions]");
    const observed = [body];
    if (editor) observed.push(editor);
    if (actions) observed.push(actions);
    const leading = body.parentElement?.querySelector<HTMLElement>(LEADING);
    if (leading) observed.push(leading);
    const stopObserving = observeResize(observed, measure);
    const mutationObserver = new MutationObserver(measure);
    mutationObserver.observe(body, { childList: true, characterData: true, subtree: true });
    return () => {
      if (frame !== null) cancelAnimationFrame(frame);
      stopObserving();
      mutationObserver.disconnect();
    };
  };
  return [isMultiline, observeBody] as const;
}
