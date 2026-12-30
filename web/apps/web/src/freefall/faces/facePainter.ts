import { BAYER, mix, readColor, type Rgb } from "../glowPainter";

/** A face is a square of this many dots. */
export const DOTS = 20;

export const FACE_COLORS = [
  "#4a72ff",
  "#ff5a52",
  "#ff8b2e",
  "#eab624",
  "#35bd6c",
  "#22b3c4",
  "#9264ff",
  "#f562a8",
] as const;

/** 1 is the body, 2 a part in a second tone, 0 nothing. `x` and `y` count dots from the middle. */
type Shape = (x: number, y: number) => 0 | 1 | 2;

const round = (x: number, y: number, radius: number) => x * x + y * y <= radius * radius;
const oval = (x: number, y: number, wide: number, high: number) =>
  (x / wide) ** 2 + (y / high) ** 2 <= 1;

/** Small things from space, all of them our own. */
const SHAPES: Readonly<Record<string, Shape>> = {
  planet: (x, y) => {
    const tilted = y - 2.6 + x * 0.22;
    const ring = oval(x, tilted, 9.9, 2.5) && !oval(x, tilted, 8, 1.1);
    if (ring && (tilted > 0 || !round(x, y, 7.2))) return 2;
    return round(x, y, 7.2) ? 1 : 0;
  },
  moon: (x, y) => {
    if (!round(x, y, 8.6)) return 0;
    const crater = round(x - 4.5, y - 5, 2) || round(x + 5.5, y - 3.6, 1.6) || round(x, y - 7, 1.2);
    return crater || round(x + 1.5, y + 7, 1.5) ? 2 : 1;
  },
  rock: (x, y) => {
    const angle = Math.atan2(y, x);
    const edge = 8.2 + Math.sin(angle * 3 + 1) * 0.9 + Math.sin(angle * 5) * 0.7;
    if (!round(x, y, edge)) return 0;
    return round(x - 5, y - 4.5, 1.7) || round(x + 4.5, y + 5.5, 1.3) ? 2 : 1;
  },
  saucer: (x, y) => {
    if (oval(x, y - 4, 9.9, 3.2)) return Math.abs(y - 4) < 1 && Math.abs(x) % 4 < 1.1 ? 2 : 1;
    return oval(x, y, 6.6, 8.2) && y < 4 ? 1 : 0;
  },
  comet: (x, y) => {
    if (round(x, y - 1.8, 7)) return 1;
    const flame = 9.8 + Math.sin(x * 1.9) * 1.8 - Math.abs(x) * 0.45;
    return Math.abs(x) < 6.2 && y < 0 && -y < flame ? 2 : 0;
  },
  alien: (x, y) => {
    const side = Math.abs(x);
    if (round(side - 5.4, y + 8.4, 1.3)) return 2;
    if (y < -5 && y > -8.4 && Math.abs(side - 3.6 + (y + 5) * 0.5) < 0.8) return 2;
    return oval(x, y - 1.4, y < 1.4 ? 8.4 : 8.4 - (y - 1.4) * 0.28, 7.9) ? 1 : 0;
  },
  rover: (x, y) => {
    const side = Math.abs(x);
    if (side < 0.9 && y < -6 && y > -9) return 2;
    if (round(x, y + 8.8, 1.2)) return 2;
    if (side > 7.4 && side < 9.6 && Math.abs(y - 1) < 3) return 2;
    return side < 7.6 && y > -6.6 && y < 8 && side + Math.abs(y - 0.7) < 13.4 ? 1 : 0;
  },
  rocket: (x, y) => {
    const side = Math.abs(x);
    if (y > 3 && side > 5.4 && side < 9.2 - (8.5 - y) * 0.6 && y < 8.5) return 2;
    if (y > 7.4 && side < 2.6 && y < 9.9) return 2;
    return y < 7.6 && side < 6.4 * Math.sqrt(Math.min(1, (y + 10) / 7.5)) ? 1 : 0;
  },
  star: (x, y) => {
    const angle = Math.atan2(x, -y);
    const point = Math.cos(angle * 5) * 0.5 + 0.5;
    return round(x, y - 0.6, 6.9 + point ** 1.4 * 3) ? 1 : 0;
  },
};
export const FACE_SHAPES = Object.keys(SHAPES);

export interface Face {
  readonly shape: string;
  readonly color: number;
}

/** The same chat has the same face on every device, without anything to remember. */
export function faceOf(id: string): Face {
  let hash = 2166136261;
  for (let at = 0; at < id.length; at++) {
    hash = Math.imul(hash ^ id.charCodeAt(at), 16777619) >>> 0;
  }
  hash = Math.imul(hash ^ (hash >>> 15), 2246822519) >>> 0;
  return {
    shape: FACE_SHAPES[hash % FACE_SHAPES.length]!,
    color: (hash >>> 12) % FACE_COLORS.length,
  };
}

/** How a chat is doing, as its face shows it. */
export type Mood = "calm" | "working" | "waiting" | "asking" | "failed" | "happy" | "asleep";
type Eyes = "open" | "wide" | "blink" | "happy" | "cross" | "asleep";
export interface Pose {
  readonly eyes: Eyes;
  readonly lookX: -1 | 0 | 1;
  readonly lookY: -1 | 0 | 1;
  /** How many dots the face is up in the air. */
  readonly lift: 0 | 1;
  /** Where the light on the body comes from, in turns; null is the light at rest. */
  readonly light: number | null;
  /** When the next look is worth it, in milliseconds. Infinity: this face stands still. */
  readonly next: number;
}

const STILL: Readonly<Record<Mood, Eyes>> = {
  calm: "open",
  working: "open",
  waiting: "open",
  asking: "wide",
  failed: "cross",
  happy: "happy",
  asleep: "asleep",
};
export const WORKING_FRAME_MS = 1000 / 15;
const BLINK_MS = 130;

/** What a face does at a moment. Every face has its own `seed`, so they never blink together. */
export function poseAt(mood: Mood, now: number, seed: number, moves: boolean): Pose {
  const rest: Pose = {
    eyes: STILL[mood],
    lookX: 0,
    lookY: mood === "waiting" ? -1 : 0,
    lift: 0,
    light: null,
    next: Infinity,
  };
  if (!moves || mood === "asleep" || mood === "failed" || mood === "happy") return rest;
  const time = now + seed * 9_973;
  const every = 4_200 + (seed % 7) * 520;
  const since = time % every;
  const blinks = since < BLINK_MS;
  const nextBlink = blinks ? BLINK_MS - since : every - since;
  if (mood === "calm" || mood === "waiting") {
    return { ...rest, eyes: blinks ? "blink" : rest.eyes, next: nextBlink };
  }
  if (mood === "asking") {
    // Two little hops, then a rest: seen from the corner of the eye, but not a nuisance.
    const beat = time % 2_600;
    const lift = beat < 160 || (beat >= 320 && beat < 480) ? 1 : 0;
    const nextHop = [160, 320, 480, 2_600].find((at) => at > beat)! - beat;
    return {
      ...rest,
      eyes: blinks ? "blink" : rest.eyes,
      lift,
      next: Math.min(nextHop, nextBlink),
    };
  }
  // Reads along: left to right, and down a little at the end of a line.
  const line = (time % 2_400) / 2_400;
  return {
    eyes: blinks ? "blink" : "open",
    lookX: line < 0.3 ? -1 : line < 0.62 ? 0 : 1,
    lookY: 1,
    lift: time % 900 < 450 ? 1 : 0,
    light: (time % 3_200) / 3_200,
    next: WORKING_FRAME_MS,
  };
}

const WHITE: Rgb = [255, 255, 255];
const NIGHT: Rgb = [14, 14, 26];

export function paintFace(pixels: Uint8ClampedArray, face: Face, pose: Pose) {
  pixels.fill(0);
  const shape = SHAPES[face.shape] ?? SHAPES.moon!;
  const color = readColor(FACE_COLORS[face.color] ?? FACE_COLORS[0]);
  const asleep = pose.eyes === "asleep";
  const tones = [
    mix(color, NIGHT, 0.62),
    mix(color, NIGHT, 0.32),
    color,
    mix(color, WHITE, 0.42),
  ] as const;
  const put = (column: number, row: number, [red, green, blue]: Rgb) => {
    const y = row - pose.lift;
    if (column < 0 || column >= DOTS || y < 0 || y >= DOTS) return;
    const at = (y * DOTS + column) * 4;
    pixels[at] = red;
    pixels[at + 1] = green;
    pixels[at + 2] = blue;
    pixels[at + 3] = 255;
  };
  // At rest the light comes from the upper left; while working it goes around.
  const angle = -Math.PI * 0.75 + (pose.light ?? 0) * Math.PI * 2;
  const lightX = Math.cos(angle) * 5.5;
  const lightY = Math.sin(angle) * 5.5;
  for (let row = 0; row < DOTS; row++) {
    for (let column = 0; column < DOTS; column++) {
      const x = column - (DOTS - 1) / 2;
      const y = row - (DOTS - 1) / 2;
      const part = shape(x, y);
      if (part === 0) continue;
      const near = 1 - Math.hypot(x - lightX, y - lightY) / 16;
      const level = Math.max(0, Math.min(0.999, near * 1.12 - (asleep ? 0.3 : 0))) * 3;
      const step = Math.floor(level);
      const tone = step + (level - step > BAYER[(row & 7) * 8 + (column & 7)]! ? 1 : 0);
      put(column, row, tones[part === 2 ? (tone + 2) % 4 : tone]!);
    }
  }
  // The ring and the flame leave the face free.
  const middle = face.shape === "saucer" ? 7 : face.shape === "comet" ? 11 : 9;
  for (const left of [5, 12]) paintEye(put, left, middle, pose, left === 5);
}

function paintEye(
  put: (column: number, row: number, color: Rgb) => void,
  left: number,
  middle: number,
  { eyes, lookX, lookY }: Pose,
  first: boolean,
) {
  const dots = (list: readonly (readonly [number, number])[], color: Rgb) => {
    for (const [x, y] of list) put(left + x, middle + y, color);
  };
  switch (eyes) {
    case "blink":
    case "asleep":
      return dots(
        [
          [0, 1],
          [1, 1],
          [2, 1],
        ],
        NIGHT,
      );
    case "happy":
      return dots(
        [
          [0, 1],
          [1, 0],
          [2, 1],
          [0, 2],
          [2, 2],
        ],
        NIGHT,
      );
    case "cross":
      return dots(
        [
          [0, -1],
          [2, -1],
          [1, 0],
          [0, 1],
          [2, 1],
        ],
        NIGHT,
      );
    default: {
      const top = eyes === "wide" ? -2 : -1;
      const bottom = 2;
      for (let y = top; y <= bottom; y++) {
        for (let x = 0; x < 3; x++) put(left + x, middle + y, WHITE);
      }
      // Two dots of three. Looking straight ahead, the eyes look at each other a little.
      const pupil = lookX === 0 ? (first ? 1 : 0) : lookX < 0 ? 0 : 1;
      const row = eyes === "wide" ? 0 : lookY;
      dots(
        [
          [pupil, row],
          [pupil + 1, row],
          [pupil, row + 1],
          [pupil + 1, row + 1],
        ],
        NIGHT,
      );
    }
  }
}
