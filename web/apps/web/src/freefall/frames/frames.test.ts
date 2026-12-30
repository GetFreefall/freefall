import { assert, it } from "vite-plus/test";

import { frameAfter, frameBefore, frameName, type ShowFrame } from "./frames";

/** A film whose frames start at these moments, and what was asked of it. */
function film(starts: readonly number[]) {
  const asked: number[] = [];
  const show: ShowFrame = async (time) => {
    asked.push(time);
    return starts.findLast((start) => start <= time) ?? 0;
  };
  return { show, asked };
}

it("goes one frame further and back, also when frames differ in length", async () => {
  // 60 a second, then the pause of a screen recording, then 60 a second again.
  const starts = [0, 1 / 60, 2 / 60, 0.5, 0.5 + 1 / 60, 0.5 + 2 / 60];
  const { show } = film(starts);
  let at = 0;
  let length: number | null = null;
  const seen = [at];
  for (let step = 0; step < 5; step++) {
    const shown = await frameAfter(show, at, 0.6, length);
    length = Math.min(length ?? Infinity, shown - at);
    at = shown;
    seen.push(at);
  }
  assert.deepEqual(seen, starts);
  for (const start of starts.toReversed().slice(1)) {
    at = await frameBefore(show, at);
    assert.equal(at, start);
  }
  assert.equal(await frameBefore(show, 0), 0);
});

it("asks once for a frame when it knows how long they are, and stops at the end", async () => {
  const starts = Array.from({ length: 30 }, (_, frame) => frame / 30);
  const { show, asked } = film(starts);
  assert.equal(await frameAfter(show, starts[4]!, 1, 1 / 30), starts[5]);
  assert.lengthOf(asked, 1);
  assert.equal(await frameAfter(show, starts[29]!, 1, 1 / 30), starts[29]);
  assert.isTrue(asked.every((time) => time <= 1));
});

it("gives the picture a name every system takes", () => {
  assert.equal(frameName("My clip: take 2.mov", 4.231), "My clip take 2 at 4.23 s.png");
  assert.equal(frameName("", 0), "video at 0.00 s.png");
});
