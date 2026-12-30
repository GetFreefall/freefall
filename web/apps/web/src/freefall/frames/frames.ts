import { createStore } from "zustand/vanilla";

import { closeExpandedImagePreview } from "~/components/chat/ExpandedImageDialog";
import { toastManager } from "~/components/ui/toast";
import { openChat } from "../openChat";

export interface FrameVideo {
  readonly src: string;
  readonly label: string;
  /** Where the owner paused. */
  readonly time: number;
  /** An address made for this window, to give back when it closes. */
  readonly own: boolean;
}
export const framesStore = createStore<{ readonly video: FrameVideo | null }>(() => ({
  video: null,
}));

const failed = (title: string, description?: string) =>
  toastManager.add({ type: "error", title, ...(description ? { description } : {}) });

/** Opens the window to pick a frame, at the moment the video is at now. */
export async function openFrames(video: HTMLVideoElement, label: string) {
  if (!openChat()?.composer.current) {
    failed("Open a chat first", "The frame goes in its message box.");
    return;
  }
  video.pause();
  const time = video.currentTime;
  let src = video.currentSrc || video.src;
  let own = false;
  if (src.startsWith("blob:")) {
    // The big preview takes its address back when it closes, so this window needs its own.
    try {
      src = URL.createObjectURL(await (await fetch(src)).blob());
      own = true;
    } catch {
      // It still works for as long as the first one does.
    }
  }
  closeFrames();
  closeExpandedImagePreview();
  framesStore.setState({ video: { src, label, time, own } });
}

export function closeFrames() {
  const { video } = framesStore.getState();
  if (video === null) return;
  framesStore.setState({ video: null });
  if (video.own) URL.revokeObjectURL(video.src);
}

/** Puts the picture in the message box, with where it comes from, ready to write what is wrong. */
export function sendFrame(file: File, label: string, time: number): boolean {
  const composer = openChat()?.composer.current;
  if (!composer?.acceptsNewAttachments) {
    failed("The message box is busy", "Try again in a moment.");
    return false;
  }
  composer.addDroppedFiles([file]);
  const name = label.trim() || "the video";
  const line = composer.readSnapshot().value.trim() === "" ? "" : "\n";
  composer.insertTextAtEnd(`${line}At ${secondsOf(time)} in ${name}: `, {
    ensureLeadingBoundary: true,
  });
  return true;
}

export const secondsOf = (time: number) => `${time.toFixed(2)} s`;

export function frameName(label: string, time: number): string {
  const name = label
    .replace(/\.\w{2,5}$/, "")
    .replaceAll(/[^\p{L}\p{N}._-]+/gu, " ")
    .trim()
    .slice(0, 60)
    .trim();
  return `${name || "video"} at ${secondsOf(time)}.png`;
}

/** Shows the frame of a moment and answers when that frame starts. */
export type ShowFrame = (time: number) => Promise<number>;

/** A little more than rounding, and a lot less than a frame. */
const HAIR = 0.002;
/** Nobody films faster, so a step this small never jumps over a frame. */
const SMALL = 1 / 120;
const MOST_STEPS = 60;

/** A video does not say how long its frames are, so this looks until another one shows. */
export async function frameAfter(show: ShowFrame, at: number, end: number, length: number | null) {
  let look = at + (length ?? SMALL) + HAIR / 2;
  for (let step = 0; step < MOST_STEPS && look < end + SMALL; step++, look += SMALL) {
    const shown = await show(Math.min(look, end));
    if (shown > at + HAIR / 2) return shown;
  }
  return at;
}
export const frameBefore = (show: ShowFrame, at: number) => show(Math.max(0, at - HAIR));

/** When the frame that shows now starts, by its video. Between two frames `currentTime` is later. */
const starts = new WeakMap<HTMLVideoElement, number>();

/** Calls with the start of the next frame that is drawn. */
export const onFrame = (video: HTMLVideoElement, drawn: (start: number) => void) =>
  video.requestVideoFrameCallback((_now, { mediaTime }) => {
    starts.set(video, mediaTime);
    drawn(mediaTime);
  });

/** Longer than a computer needs to draw a frame it has already found. */
const SURE_MS = 250;
export const showIn =
  (video: HTMLVideoElement): ShowFrame =>
  (time) =>
    new Promise((resolve) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const listening = new AbortController();
      const done = (shown: number) => {
        clearTimeout(timer);
        listening.abort();
        video.cancelVideoFrameCallback(waiting);
        resolve(shown);
      };
      const waiting = onFrame(video, done);
      // The same frame again is not always drawn again.
      const late = () => {
        timer = setTimeout(() => done(starts.get(video) ?? video.currentTime), SURE_MS);
      };
      video.addEventListener("seeked", late, { signal: listening.signal });
      video.addEventListener("error", () => done(time), { signal: listening.signal });
      video.currentTime = time;
    });

/** The frame that shows now. Throws for a video from a website that does not allow it. */
export async function pictureOf(video: HTMLVideoElement, name: string): Promise<File> {
  const canvas = document.createElement("canvas");
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  canvas.getContext("2d")?.drawImage(video, 0, 0);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (blob === null) throw new Error("The picture could not be made");
  return new File([blob], name, { type: "image/png" });
}
