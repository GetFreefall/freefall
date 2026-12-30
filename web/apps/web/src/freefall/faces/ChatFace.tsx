import { type ReactNode, useEffect, useRef } from "react";

import { useMediaQuery } from "~/hooks/useMediaQuery";
import { cn } from "~/lib/utils";
import { useBuiltInOn, useBuiltInSettings } from "../builtIn";
import { followClock } from "./faceClock";
import { DOTS, type Face, type Mood, paintFace, poseAt } from "./facePainter";
import { loadFaces, useFace } from "./faceStore";

/** Paints a face, and goes on painting while it is on the screen. */
export function FaceCanvas({
  face,
  mood = "calm",
  moves = true,
  className,
}: {
  readonly face: Face;
  readonly mood?: Mood;
  readonly moves?: boolean;
  readonly className?: string | undefined;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const still = useMediaQuery("(prefers-reduced-motion: reduce)");
  const alive = moves && !still;
  const { shape, color } = face;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- paints a canvas, by a clock outside of React
  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const picture = context.createImageData(DOTS, DOTS);
    const seed = shape.length * 31 + color * 7 + ((Math.random() * 100) | 0);
    let painted = "";
    const draw = (now: number) => {
      const pose = poseAt(mood, now, seed, alive);
      const { next, ...look } = pose;
      const key = JSON.stringify(look);
      if (key !== painted) {
        painted = key;
        paintFace(picture.data, { shape, color }, pose);
        context.putImageData(picture, 0, 0);
      }
      return next;
    };
    draw(performance.now());
    let stop: (() => void) | undefined;
    const observer = new IntersectionObserver((entries) => {
      stop?.();
      stop = entries.at(-1)?.isIntersecting ? followClock(draw) : undefined;
    });
    if (alive) observer.observe(canvas);
    return () => {
      observer.disconnect();
      stop?.();
    };
  }, [shape, color, mood, alive]);
  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      width={DOTS}
      height={DOTS}
      className={cn("shrink-0 [image-rendering:pixelated]", className)}
    />
  );
}

const SIZES: Readonly<Record<string, string>> = {
  small: "size-5",
  normal: "size-[30px]",
  big: "size-10 -my-1.5",
};
const BADGES = {
  needs: "bg-warning",
  failed: "bg-destructive",
  unread: "bg-sidebar-foreground",
} as const;

/** The face of a chat in the sidebar; `null` while faces are off, and then `instead` is shown. */
export function ChatFace({
  threadId,
  mood,
  badge,
  line = false,
  instead = null,
}: {
  readonly threadId: string;
  readonly mood: Mood;
  /** A dot in the corner, for a row that has no other sign. */
  readonly badge?: keyof typeof BADGES | undefined;
  /** In a row of one line: always small. */
  readonly line?: boolean;
  readonly instead?: ReactNode;
}) {
  const face = useFace(threadId);
  const { size, moves } = useBuiltInSettings("faces");
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- asks once which faces were chosen on other devices
  useEffect(loadFaces, []);
  if (!useBuiltInOn("faces")) return instead;
  return (
    <span data-chat-face={mood} className="relative flex shrink-0 items-center">
      <FaceCanvas
        face={face}
        mood={mood}
        moves={moves !== false}
        className={line ? SIZES.small : (SIZES[String(size)] ?? SIZES.normal)}
      />
      {badge ? (
        <span
          aria-hidden
          className={cn(
            "absolute -end-0.5 -bottom-0.5 size-2 rounded-full ring-2 ring-sidebar",
            BADGES[badge],
          )}
        />
      ) : null}
    </span>
  );
}

const MOODS: Readonly<Record<string, Mood>> = {
  connecting: "waiting",
  reconnecting: "waiting",
  offline: "asleep",
  approval: "asking",
  input: "asking",
  action: "asking",
  request: "asking",
  preparing: "working",
  working: "working",
  waiting: "waiting",
  failed: "failed",
  limited: "asleep",
};
export const moodOf = (status: string, unread: boolean, settled: boolean): Mood =>
  MOODS[status] ?? (unread ? "happy" : settled ? "asleep" : "calm");
