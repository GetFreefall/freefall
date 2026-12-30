/* oxlint-disable t3code/no-untranslated-copy -- Freefall is ours alone and stays English */
import { FilmIcon } from "~/classicIcons";
import { Button } from "~/components/ui/button";
import { useBuiltInOn } from "../builtIn";
import { openFrames } from "./frames";

/** On a video, there when its own controls are. */
export default function FrameButton({ label }: { readonly label: string }) {
  if (!useBuiltInOn("frames")) return null;
  return (
    <span
      data-frame-button=""
      className="absolute end-2 top-2 z-10 opacity-0 transition-opacity group-focus-within/video:opacity-100 group-hover/video:opacity-100 pointer-coarse:opacity-100 motion-reduce:transition-none"
    >
      <Button
        type="button"
        size="xs"
        variant="overlay"
        onClick={(event) => {
          const video = event.currentTarget.closest("[data-video-player]")?.querySelector("video");
          if (video) void openFrames(video, label);
        }}
      >
        <FilmIcon aria-hidden />
        Use a frame
      </Button>
    </span>
  );
}
