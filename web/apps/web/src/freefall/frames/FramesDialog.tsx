/* oxlint-disable t3code/no-untranslated-copy -- Freefall is ours alone and stays English */
import { type KeyboardEvent, useRef, useState } from "react";
import { useStore } from "zustand";

import { ChevronLeftIcon, ChevronRightIcon, PauseIcon, PencilIcon, PlayIcon } from "~/classicIcons";
import {
  ImageAnnotationOverlay,
  type ImageAnnotationStatus,
} from "~/components/chat/ImageAnnotationOverlay";
import { ZoomableImage } from "~/components/chat/ZoomableImage";
import { readMediaBlob } from "~/components/media/mediaContent";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "~/components/ui/dialog";
import {
  closeFrames,
  frameAfter,
  frameBefore,
  frameName,
  framesStore,
  type FrameVideo,
  onFrame,
  pictureOf,
  secondsOf,
  sendFrame,
  showIn,
} from "./frames";

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

interface Drawing {
  readonly file: File;
  readonly src: string;
  readonly time: number;
}

export function FramesDialog() {
  const video = useStore(framesStore, (state) => state.video);
  return video === null ? null : <Frames key={video.src} video={video} />;
}

function Frames({ video }: { readonly video: FrameVideo }) {
  const [drawing, setDrawing] = useState<Drawing | null>(null);
  /** Where it opens, also after drawing. */
  const [start, setStart] = useState(video.time);
  if (drawing === null) {
    return <Pick video={video} start={start} onDraw={setDrawing} />;
  }
  const back = () => {
    setStart(drawing.time);
    setDrawing(null);
    URL.revokeObjectURL(drawing.src);
  };
  return <Draw drawing={drawing} label={video.label} onBack={back} />;
}

function Pick({
  video: { src, label },
  start,
  onDraw,
}: {
  readonly video: FrameVideo;
  readonly start: number;
  readonly onDraw: (drawing: Drawing) => void;
}) {
  const element = useRef<HTMLVideoElement | null>(null);
  const slider = useRef<HTMLInputElement | null>(null);
  const [time, setTime] = useState(start);
  const [end, setEnd] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  /** The whole video, for a website that lets nobody read it in pieces. */
  const [copy, setCopy] = useState<string | null>(null);
  /** The shortest frame so far: the next one is at least this far. */
  const length = useRef<number | null>(null);
  const jumping = useRef<Promise<unknown> | null>(null);
  /** The moment to go to when the jump that is busy ends: dragging asks for more than a video can show. */
  const next = useRef<number | null>(null);

  /** One jump at a time. Not started while another is busy. */
  const jump = (go: (video: HTMLVideoElement) => Promise<number>) => {
    const { current: video } = element;
    if (video === null || jumping.current !== null) return;
    video.pause();
    jumping.current = go(video).then((shown) => {
      jumping.current = null;
      const { current: wanted } = next;
      next.current = null;
      if (wanted === null) setTime(shown);
      else jump((again) => showIn(again)(wanted));
    });
  };
  const goTo = (wanted: number) => {
    setTime(wanted);
    if (jumping.current !== null) next.current = wanted;
    else jump((video) => showIn(video)(wanted));
  };
  const step = (way: -1 | 1) =>
    jump(async (video) => {
      const show = showIn(video);
      if (way < 0) return frameBefore(show, time);
      const shown = await frameAfter(show, time, end, length.current);
      if (shown > time) length.current = Math.min(length.current ?? Infinity, shown - time);
      return shown;
    });
  const toggle = () => {
    const { current: video } = element;
    if (video === null) return;
    if (video.paused) void video.play().catch(() => undefined);
    else jump((paused) => showIn(paused)(paused.currentTime));
  };

  const take = async (use: (file: File, at: number) => void) => {
    const { current: video } = element;
    if (video === null || busy) return;
    setBusy(true);
    setProblem(null);
    try {
      video.pause();
      while (jumping.current !== null) await jumping.current;
      // Exactly the frame that the number says, also right after playing.
      const at = await showIn(video)(video.currentTime);
      use(await pictureOf(video, frameName(label, at)), at);
    } catch (error) {
      setProblem(messageOf(error));
    }
    setBusy(false);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
    const way = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : null;
    if (way !== null) {
      event.preventDefault();
      step(way);
    } else if (event.key === " " && !(event.target as HTMLElement).closest("button")) {
      event.preventDefault();
      toggle();
    }
  };

  const onError = () => {
    if (copy !== null || src.startsWith("blob:")) {
      setProblem("This video cannot be played here.");
      return;
    }
    readMediaBlob(src).then(
      (blob) => setCopy(URL.createObjectURL(blob)),
      (error: unknown) => setProblem(messageOf(error)),
    );
  };
  const close = () => {
    if (copy !== null) URL.revokeObjectURL(copy);
    closeFrames();
  };

  const ready = end > 0;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogPopup className="max-w-4xl" initialFocus={slider} onKeyDown={onKeyDown}>
        <DialogHeader>
          <DialogTitle>{label || "Video"}</DialogTitle>
          <DialogDescription>
            Go to the moment you mean, and put it in your message.
            <span className="pointer-coarse:hidden"> Arrow keys go one frame, space plays.</span>
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <video
            ref={element}
            key={copy ?? src}
            src={copy ?? src}
            // Without this the browser does not let a frame of it out.
            crossOrigin="anonymous"
            aria-label={label || "Video"}
            muted
            playsInline
            preload="auto"
            className="mx-auto max-h-[56dvh] min-h-32 w-auto max-w-full rounded-md bg-black"
            onLoadedMetadata={(event) => {
              const { duration } = event.currentTarget;
              // A recording that never got its length: the end shows it.
              if (!Number.isFinite(duration)) event.currentTarget.currentTime = 1e7;
              else {
                setEnd(duration);
                goTo(Math.min(start, duration));
              }
            }}
            onDurationChange={(event) => {
              const { duration } = event.currentTarget;
              if (end > 0 || event.currentTarget.currentTime === 0 || !Number.isFinite(duration)) {
                return;
              }
              setEnd(duration);
              goTo(Math.min(start, duration));
            }}
            onPlay={(event) => {
              const { currentTarget: video } = event;
              setPlaying(true);
              const follow = (shown: number) => {
                if (video.paused) return;
                setTime(shown);
                onFrame(video, follow);
              };
              onFrame(video, follow);
            }}
            onPause={() => setPlaying(false)}
            onEnded={() => setPlaying(false)}
            onError={onError}
          />
          <input
            ref={slider}
            type="range"
            aria-label="Moment"
            aria-valuetext={secondsOf(time)}
            min={0}
            max={end || 1}
            step={0.01}
            value={time}
            // Never switched off: it has the focus from the start, so the arrow keys work.
            onChange={(event) => ready && goTo(Number(event.currentTarget.value))}
            className="h-6 w-full cursor-pointer accent-primary"
          />
          <div className="flex items-center gap-2">
            <Button
              size="icon-sm"
              variant="outline"
              aria-label="One frame back"
              title="One frame back"
              disabled={!ready}
              onClick={() => step(-1)}
            >
              <ChevronLeftIcon />
            </Button>
            <Button
              size="icon-sm"
              variant="outline"
              aria-label={playing ? "Pause" : "Play"}
              disabled={!ready}
              onClick={toggle}
            >
              {playing ? <PauseIcon /> : <PlayIcon />}
            </Button>
            <Button
              size="icon-sm"
              variant="outline"
              aria-label="One frame further"
              title="One frame further"
              disabled={!ready}
              onClick={() => step(1)}
            >
              <ChevronRightIcon />
            </Button>
            <span className="ms-auto text-xs text-muted-foreground tabular-nums">
              {`${secondsOf(time)} of ${secondsOf(end)}`}
            </span>
          </div>
        </DialogPanel>
        <DialogFooter>
          <p role="alert" className="me-auto self-center text-xs text-destructive-foreground">
            {problem}
          </p>
          <Button
            variant="outline"
            disabled={!ready || busy}
            onClick={() =>
              void take((file, at) => {
                if (copy !== null) URL.revokeObjectURL(copy);
                onDraw({ file, src: URL.createObjectURL(file), time: at });
              })
            }
          >
            <PencilIcon />
            Draw on it
          </Button>
          <Button
            disabled={!ready || busy}
            onClick={() =>
              void take((file, at) => {
                if (sendFrame(file, label, at)) close();
              })
            }
          >
            Add to message
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

/** The same drawing tools as for a picture in the message box. */
function Draw({
  drawing: { file, src, time },
  label,
  onBack,
}: {
  readonly drawing: Drawing;
  readonly label: string;
  readonly onBack: () => void;
}) {
  const [{ saving }, setStatus] = useState<ImageAnnotationStatus>({ dirty: false, saving: false });
  const close = () => {
    closeFrames();
    URL.revokeObjectURL(src);
  };
  return (
    <Dialog
      open
      onOpenChange={(open, { reason }) => {
        // A line that ends beside the picture must not close it.
        if (!open && reason === "escape-key" && !saving) onBack();
      }}
    >
      <DialogPopup
        variant="media"
        mediaControlsPlacement="inside"
        showCloseButton={false}
        bottomStickOnMobile={false}
        className="row-start-1 h-full max-h-[92vh] w-[92vw] max-w-[92vw] items-center justify-center overflow-visible [--media-width:92vw] sm:[--media-width:calc(92vw-96px)]"
      >
        <DialogTitle className="sr-only">Draw on the frame</DialogTitle>
        <ZoomableImage
          src={src}
          name={file.name}
          mimeType={file.type}
          onError={onBack}
          overlay={
            <ImageAnnotationOverlay
              target={{
                file,
                name: file.name,
                mimeType: file.type,
                save: async (edited) =>
                  sendFrame(edited, label, time) ? { src, file: edited } : null,
              }}
              onStatusChange={setStatus}
              onSaved={close}
              onExit={onBack}
            />
          }
        />
        <div className="mt-3 flex items-center gap-3 text-xs text-white/80">
          Done puts it in your message.
          <Button size="xs" variant="overlay" disabled={saving} onClick={onBack}>
            Another frame
          </Button>
        </div>
      </DialogPopup>
    </Dialog>
  );
}
