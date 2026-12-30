/**
 * One clock for all faces. Every face says when its next look is due, and the clock sleeps until the
 * first of them; with only sleeping chats on the screen it does not run at all.
 */
type Draw = (now: number) => number;

const due = new Map<Draw, number>();
let timer: ReturnType<typeof setTimeout> | undefined;
/** While the owner works in another app, a face may be a little late. */
const BEHIND_MS = 250;

function run() {
  timer = undefined;
  if (document.visibilityState !== "visible") return;
  const now = performance.now();
  for (const [draw, at] of due) if (at <= now + 4) due.set(draw, now + draw(now));
  plan();
}

function plan() {
  clearTimeout(timer);
  timer = undefined;
  if (document.visibilityState !== "visible") return;
  const first = Math.min(Infinity, ...due.values());
  if (first === Infinity) return;
  const least = document.hasFocus() ? 0 : BEHIND_MS;
  timer = setTimeout(run, Math.max(least, first - performance.now()));
}

export function followClock(draw: Draw): () => void {
  if (due.size === 0) document.addEventListener("visibilitychange", plan);
  due.set(draw, 0);
  plan();
  return () => {
    due.delete(draw);
    if (due.size > 0) return;
    document.removeEventListener("visibilitychange", plan);
    clearTimeout(timer);
    timer = undefined;
  };
}
