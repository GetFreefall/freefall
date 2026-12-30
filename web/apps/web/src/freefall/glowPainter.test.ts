import { describe, expect, it } from "vite-plus/test";

import { paintGlow, readColor, shapeGlow, toneRamp } from "./glowPainter";

const WIDTH = 60;
const HEIGHT = 40;
const glow = shapeGlow({ x: 30, y: 30, radiusX: 25, radiusY: 20, strength: 1 }, WIDTH, HEIGHT);
const tones = toneRamp(readColor("#2f55e0"), true);
const paint = (phase: number | null) => {
  const pixels = new Uint8ClampedArray(WIDTH * HEIGHT * 4);
  paintGlow(pixels, WIDTH, glow, tones, phase);
  return pixels;
};

describe("dither glow", () => {
  it("is brightest in the middle and empty outside", () => {
    const pixels = paint(null);
    const alpha = (x: number, y: number) => pixels[(y * WIDTH + x) * 4 + 3];
    expect(alpha(30, 30)).toBe(255);
    expect(alpha(1, 1)).toBe(0);
  });

  it("moves with the phase and stands still without one", () => {
    expect(paint(null)).toEqual(paint(null));
    const changed = paint(1).filter((value, index) => index % 4 === 3 && value !== paint(2)[index]);
    expect(changed.length).toBeGreaterThan(20);
  });

  it("falls back to blue for a color it cannot read", () => {
    expect(readColor("nonsense")).toEqual([47, 85, 224]);
  });
});
