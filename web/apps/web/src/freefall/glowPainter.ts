/**
 * A soft round light turned into dots: ordered dithering with a Bayer pattern, our own version of a
 * technique from the time of 16-color screens. One picture dot is CELL screen pixels wide.
 */
export const CELL = 3;

/** Where a dot of the 8 by 8 pattern switches on, 0 to 1. */
export const BAYER = (() => {
  let matrix = [[0]];
  while (matrix.length < 8) {
    const size = matrix.length;
    const next = Array.from({ length: size * 2 }, () => Array.from<number>({ length: size * 2 }));
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const value = 4 * matrix[y]![x]!;
        next[y]![x] = value;
        next[y]![x + size] = value + 2;
        next[y + size]![x] = value + 3;
        next[y + size]![x + size] = value + 1;
      }
    }
    matrix = next;
  }
  return Float32Array.from(matrix.flat(), (value) => (value + 0.5) / 64);
})();

export type Rgb = readonly [number, number, number];

export function readColor(hex: string): Rgb {
  const value = /^#([\da-f]{6})$/i.exec(hex)?.[1];
  if (value === undefined) return [47, 85, 224];
  return [0, 2, 4].map((at) => Number.parseInt(value.slice(at, at + 2), 16)) as unknown as Rgb;
}

export const mix = (from: Rgb, to: Rgb, share: number) =>
  from.map((value, index) => Math.round(value + (to[index]! - value) * share)) as unknown as Rgb;

/** From the faint edge to the core. On a dark page the light gets paler, on a light one fuller. */
export function toneRamp(color: Rgb, dark: boolean): readonly Rgb[] {
  const white: Rgb = [255, 255, 255];
  return dark
    ? [mix(color, [0, 0, 0], 0.62), mix(color, [0, 0, 0], 0.3), color, mix(color, white, 0.5)]
    : [mix(color, white, 0.78), mix(color, white, 0.58), mix(color, white, 0.36), color];
}

export interface GlowShape {
  /** All in dots of the picture. */
  readonly x: number;
  readonly y: number;
  readonly radiusX: number;
  readonly radiusY: number;
  readonly strength: number;
}

export interface Glow {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  /** The resting light of every dot in the rectangle, 0 at the edge and 1 in the middle. */
  readonly light: Float32Array;
}

/** The part that stays the same from frame to frame, worked out once for a size. */
export function shapeGlow(shape: GlowShape, width: number, height: number): Glow {
  const top = Math.max(0, Math.floor(shape.y - shape.radiusY));
  const bottom = Math.max(top, Math.min(height, Math.ceil(shape.y + shape.radiusY)));
  const left = Math.max(0, Math.floor(shape.x - shape.radiusX));
  const right = Math.max(left, Math.min(width, Math.ceil(shape.x + shape.radiusX)));
  const light = new Float32Array((right - left) * (bottom - top));
  let at = 0;
  for (let y = top; y < bottom; y++) {
    for (let x = left; x < right; x++) {
      const distance = Math.hypot((x - shape.x) / shape.radiusX, (y - shape.y) / shape.radiusY);
      light[at++] = distance >= 1 ? 0 : (1 - distance) ** 1.7 * shape.strength;
    }
  }
  return { left, top, width: right - left, height: bottom - top, light };
}

/** How much brighter or darker the drifting waves make the light at most. */
const WAVES = 0.62;
/**
 * Three slow waves of light rise and cross each other. Each is one number for the column times one
 * for the row, so a frame needs no sine for every dot.
 */
function wavesOf(length: number, frequencies: readonly [number, number, number], phases: number[]) {
  return frequencies.map((frequency, wave) =>
    Float32Array.from({ length }, (_, index) => Math.sin(index * frequency + phases[wave]!)),
  );
}

/** Paints the glow's rectangle. `phase` is how far the waves have come; null is the light at rest. */
export function paintGlow(
  pixels: Uint8ClampedArray,
  pictureWidth: number,
  glow: Glow,
  tones: readonly Rgb[],
  phase: number | null,
) {
  const { left, top, width, height, light } = glow;
  const [ax, bx, cx] = wavesOf(
    width,
    [0.043, 0.027, 0.071],
    [(phase ?? 0) * 0.5, (phase ?? 0) * -0.37, (phase ?? 0) * 0.23],
  ) as [Float32Array, Float32Array, Float32Array];
  const [ay, by, cy] = wavesOf(
    height,
    [0.052, 0.083, 0.037],
    [(phase ?? 0) * 1.1, (phase ?? 0) * 0.8 + 2, (phase ?? 0) * 1.5 + 4],
  ) as [Float32Array, Float32Array, Float32Array];
  const waves = phase === null ? 0 : WAVES / 2;
  let dot = 0;
  for (let row = 0; row < height; row++) {
    const y = top + row;
    let at = (y * pictureWidth + left) * 4;
    for (let column = 0; column < width; column++, at += 4) {
      const rest = light[dot++]!;
      if (rest === 0) {
        pixels[at + 3] = 0;
        continue;
      }
      const wave =
        ax[column]! * ay[row]! + bx[column]! * by[row]! + cx[column]! * cy[row]! + ay[row]! * 0.5;
      // The middle stays calmer than the edge, or it would blink.
      const level = Math.max(0, rest * (1 + wave * waves * (1 - rest * 0.6))) * tones.length;
      const step = Math.floor(level);
      const on = level - step > BAYER[(y & 7) * 8 + ((left + column) & 7)]! ? 1 : 0;
      const tone = Math.min(tones.length, step + on);
      if (tone === 0) {
        pixels[at + 3] = 0;
        continue;
      }
      const [red, green, blue] = tones[tone - 1]!;
      pixels[at] = red;
      pixels[at + 1] = green;
      pixels[at + 2] = blue;
      pixels[at + 3] = 255;
    }
  }
}
