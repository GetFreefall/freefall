/* oxlint-disable t3code/no-untranslated-copy -- before and after is ours alone and stays English */
import { useRef } from "react";

const STEP = 0.02;

/** The line between before (left) and after (right). `split` goes from 0 to 1. */
export function SplitHandle({
  split,
  onSplit,
}: {
  readonly split: number;
  readonly onSplit: (split: number) => void;
}) {
  const dragging = useRef(false);
  const move = (element: HTMLElement, x: number) => {
    const box = element.parentElement?.getBoundingClientRect();
    if (box) onSplit(Math.min(1, Math.max(0, (x - box.left) / box.width)));
  };
  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label="Line between before and after"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(split * 100)}
      className="absolute inset-y-0 z-10 w-8 -translate-x-1/2 cursor-ew-resize touch-none outline-none before:absolute before:inset-y-0 before:start-1/2 before:w-0.5 before:-translate-x-1/2 before:bg-background after:absolute after:start-1/2 after:top-1/2 after:h-9 after:w-3 after:-translate-1/2 after:rounded-full after:border after:bg-background focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring"
      style={{ left: `${split * 100}%` }}
      onClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => {
        dragging.current = true;
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        if (dragging.current) move(event.currentTarget, event.clientX);
      }}
      onPointerUp={() => {
        dragging.current = false;
      }}
      onPointerCancel={() => {
        dragging.current = false;
      }}
      onKeyDown={(event) => {
        const step = { ArrowLeft: -STEP, ArrowRight: STEP }[event.key];
        if (step === undefined) return;
        // The arrow keys of the film itself go to another frame.
        event.preventDefault();
        event.stopPropagation();
        onSplit(Math.min(1, Math.max(0, split + step)));
      }}
    />
  );
}

/** What is on which side. */
export function SideName({ side, name }: { readonly side: "old" | "new"; readonly name: string }) {
  return (
    <span
      className={`pointer-events-none absolute top-1.5 rounded-md bg-background/85 px-1.5 py-0.5 text-xs text-foreground ${
        side === "old" ? "left-1.5" : "right-1.5"
      }`}
    >
      {name}
    </span>
  );
}
