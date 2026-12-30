import { useEffect, useRef, useSyncExternalStore } from "react";

import { useMediaQuery } from "~/hooks/useMediaQuery";
import { useTheme } from "~/hooks/useTheme";
import { observeResize } from "~/lib/observeResize";
import { GLOW_COLOR, useBuiltInSettings } from "./builtIn";
import { CELL, type Glow, paintGlow, readColor, shapeGlow, toneRamp } from "./glowPainter";

const SIZES: Readonly<Record<string, number>> = { small: 0.72, normal: 1, big: 1.35 };
/** Dots only ever jump, so thirty times a second looks smooth; more would only cost battery. */
const FRAME_MS = 1000 / 30;
/** While the owner works in another app, the dots only need to be alive. */
const BEHIND_FRAME_MS = 1000 / 4;
/** Looking where the message box is costs more than painting: often only while it moves. */
const MEASURE_MS = 100;
const SETTLE_MS = 600;
/** The waves pick up speed while the agent works, and slow down again after. */
const WORKING_SPEED = 2.6;

/** The color the theme in use brings for the glow, if any. */
const glowOfTheme = () =>
  getComputedStyle(document.documentElement).getPropertyValue("--glow-color").trim();

function watchTheme(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributeFilter: ["data-theme-id"] });
  return () => observer.disconnect();
}

const EVERY_BIT = Array.from({ length: 101 }, (_, part) => part / 100);
/**
 * Calls once when the box is no longer where it is now, and costs nothing until then: the browser
 * watches a window exactly around the box, and says so when a part of it is outside.
 */
function whenMoved(box: HTMLElement, onMove: () => void): () => void {
  const { left, top, right, bottom } = box.getBoundingClientRect();
  const { clientWidth, clientHeight } = document.documentElement;
  const edges = [top, clientWidth - right, clientHeight - bottom, left];
  let first = true;
  const observer = new IntersectionObserver(
    () => {
      // It always begins with how things are.
      if (first) first = false;
      else {
        observer.disconnect();
        onMove();
      }
    },
    {
      rootMargin: edges.map((edge) => `${-Math.floor(edge)}px`).join(" "),
      threshold: EVERY_BIT,
    },
  );
  observer.observe(box);
  return () => observer.disconnect();
}

/** Dots behind the message box, brightest just under it. Lies behind the messages. */
export function DitherGlow({
  composer,
  working,
}: {
  /** The box with the message box in it; null while there is none. */
  readonly composer: HTMLElement | null;
  readonly working: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { resolvedTheme } = useTheme();
  const ofTheme = useSyncExternalStore(watchTheme, glowOfTheme);
  const still = useMediaQuery("(prefers-reduced-motion: reduce)");
  const settings = useBuiltInSettings("glow");
  const color = settings.color === GLOW_COLOR && ofTheme ? ofTheme : String(settings.color);
  const size = SIZES[String(settings.size)] ?? 1;
  const strength = Number(settings.strength) / 100;
  const moving =
    !still && (settings.moves === "always" || (settings.moves === "working" && working));

  const speedRef = useRef(1);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the running picture reads it, so the dots do not start over
  useEffect(() => {
    speedRef.current = working ? WORKING_SPEED : 1;
  }, [working]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- paints a canvas and follows the size of the message box
  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    const box = composer?.querySelector<HTMLElement>('[data-slot="composer-host"]') ?? composer;
    if (!canvas || !context || !box) return;
    const tones = toneRamp(readColor(color), resolvedTheme === "dark");
    let picture: ImageData | null = null;
    let glow: Glow | null = null;
    let frame = 0;
    let last = 0;
    let speed = speedRef.current;
    let phase = performance.now() / 1000;
    const paint = () => {
      if (!picture || !glow || glow.light.length === 0) return;
      paintGlow(picture.data, picture.width, glow, tones, moving ? phase : null);
      context.putImageData(picture, 0, 0, glow.left, glow.top, glow.width, glow.height);
    };
    let measured = "";
    let measuredAt = 0;
    let movedAt = 0;
    /** Also between resizes: a new chat's message box slides from the middle to the bottom. */
    const measure = () => {
      const area = canvas.getBoundingClientRect();
      const place = box.getBoundingClientRect();
      const key = [area.width, area.height, place.left - area.left, place.bottom - area.top]
        .concat(place.width, place.height)
        .map(Math.round)
        .join();
      if (key === measured) return;
      measured = key;
      movedAt = performance.now();
      const width = Math.ceil(area.width / CELL);
      const height = Math.ceil(area.height / CELL);
      if (width === 0 || height === 0 || place.width === 0) return;
      canvas.width = width;
      canvas.height = height;
      picture = context.createImageData(width, height);
      const reach = Math.min(place.width * 0.62, area.width * 0.62);
      const shape = {
        x: (place.left + place.width / 2 - area.left) / CELL,
        y: (place.bottom + 18 - area.top) / CELL,
        radiusX: (reach * size) / CELL,
        radiusY: ((Math.min(place.height, 260) * 0.75 + 190) * size) / CELL,
        strength,
      };
      glow = shapeGlow(shape, width, height);
      paint();
    };
    let sleep = 0;
    const tick = (now: number) => {
      const front = document.hasFocus();
      if (front) frame = requestAnimationFrame(tick);
      else {
        // Asleep in between: also a frame that paints nothing costs work.
        sleep = window.setTimeout(() => {
          frame = requestAnimationFrame(tick);
        }, BEHIND_FRAME_MS);
      }
      if (front && now - last < FRAME_MS - 2) return;
      // After a pause, such as a hidden window, the waves go on from where they were.
      const seconds = Math.min(now - last, front ? 100 : BEHIND_FRAME_MS * 1.5) / 1000;
      last = now;
      speed += (speedRef.current - speed) * Math.min(1, seconds * 1.5);
      phase += seconds * speed;
      if (now - movedAt < SETTLE_MS || now - measuredAt > MEASURE_MS) {
        measuredAt = now;
        measure();
      }
      paint();
    };
    /** Back in front: at full speed at once, not after the sleep. */
    const wake = () => {
      clearTimeout(sleep);
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(tick);
    };
    let stopWaiting = () => {};
    /** For dots that stand still: looks at every frame while the box slides, and then not at all. */
    const settle = () => {
      stopWaiting();
      cancelAnimationFrame(frame);
      movedAt = performance.now();
      const look = () => {
        measure();
        if (performance.now() - movedAt < SETTLE_MS) frame = requestAnimationFrame(look);
        else stopWaiting = whenMoved(box, settle);
      };
      look();
    };
    const stopObserving = observeResize([canvas, box], moving ? measure : settle);
    if (moving) {
      measure();
      // The browser stops this by itself while the window is hidden.
      frame = requestAnimationFrame(tick);
      window.addEventListener("focus", wake);
    } else settle();
    return () => {
      window.removeEventListener("focus", wake);
      clearTimeout(sleep);
      stopObserving();
      stopWaiting();
      cancelAnimationFrame(frame);
    };
  }, [composer, color, size, strength, moving, resolvedTheme]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      data-dither-glow=""
      className="pointer-events-none absolute inset-0 -z-10 size-full [image-rendering:pixelated] print:hidden forced-colors:hidden"
    />
  );
}
