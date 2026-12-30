/* oxlint-disable t3code/no-untranslated-copy -- the cards are ours alone and stay English */
import type { ScopedThreadRef } from "@t3tools/contracts";
import { type ReactNode, useRef, useState } from "react";

import { useAssetUrlState } from "~/assets/assetUrls";
import { ChatMarkdownAssetImage } from "~/components/chat/ChatMarkdownMedia";
import type { ExpandedImagePreview } from "~/components/chat/ExpandedImagePreview";
import { InlineAudioPreview } from "~/components/files/InlineAudioPreview";
import { Toggle, ToggleGroup } from "~/components/ui/toggle-group";
import { SideName, SplitHandle } from "~/approval/SplitHandle";
import { cn } from "~/lib/utils";

const SPEEDS = [
  { value: "1", label: "1x" },
  { value: "0.5", label: "½" },
  { value: "0.25", label: "¼" },
] as const;

/** What the owner judges: a picture, a sound, or an animation that can be slowed down. */
export function ApprovalMedia({
  kind,
  path,
  before,
  label,
  threadRef,
  maxHeightRem,
  onExpand,
  videoTools,
}: {
  readonly kind: "image" | "audio" | "video";
  readonly path: string;
  /** What it would replace. */
  readonly before?: string | undefined;
  readonly label: string;
  readonly threadRef: ScopedThreadRef;
  readonly maxHeightRem: number;
  readonly onExpand?: ((preview: ExpandedImagePreview) => void) | undefined;
  /** Next to the speeds of a video. */
  readonly videoTools?: ReactNode;
}) {
  const resource = { _tag: "media-file" as const, threadId: threadRef.threadId, path };
  if (kind === "audio") {
    return (
      <InlineAudioPreview
        name={label}
        environmentId={threadRef.environmentId}
        resource={resource}
      />
    );
  }
  if (kind === "image" && before !== undefined) {
    return (
      <BeforeAndAfter
        before={before}
        after={path}
        label={label}
        threadRef={threadRef}
        maxHeightRem={maxHeightRem}
      />
    );
  }
  const media = (
    <ChatMarkdownAssetImage
      environmentId={threadRef.environmentId}
      resource={resource}
      kind={kind}
      alt={label}
      maxHeightRem={maxHeightRem}
      onImageExpand={onExpand}
    />
  );
  if (kind !== "video") return media;
  return <Slowable extra={videoTools}>{media}</Slowable>;
}

/** Two pictures on top of each other with a line to slide. */
function BeforeAndAfter({
  before,
  after,
  label,
  threadRef,
  maxHeightRem,
}: {
  readonly before: string;
  readonly after: string;
  readonly label: string;
  readonly threadRef: ScopedThreadRef;
  readonly maxHeightRem: number;
}) {
  const [split, setSplit] = useState(0.5);
  const { environmentId, threadId } = threadRef;
  const old = useAssetUrlState(environmentId, { _tag: "media-file", threadId, path: before });
  const now = useAssetUrlState(environmentId, { _tag: "media-file", threadId, path: after });
  if (old._tag === "Failure" || now._tag === "Failure") {
    return <p className="text-xs text-muted-foreground">These pictures cannot be shown.</p>;
  }
  const line = `${split * 100}%`;
  return (
    <div className="relative mx-auto w-fit max-w-full overflow-hidden rounded-md">
      {now._tag === "Success" ? (
        <img
          src={now.url}
          alt={label}
          draggable={false}
          className="block max-w-full object-contain"
          style={{ maxHeight: `${maxHeightRem}rem`, clipPath: `inset(0 0 0 ${line})` }}
        />
      ) : null}
      {old._tag === "Success" ? (
        <img
          src={old.url}
          alt={`${label}, before`}
          draggable={false}
          className="absolute inset-0 size-full object-contain"
          style={{ clipPath: `inset(0 ${100 - split * 100}% 0 0)` }}
        />
      ) : null}
      <SideName side="old" name="Before" />
      <SideName side="new" name="After" />
      <SplitHandle split={split} onSplit={setSplit} />
    </div>
  );
}

function Slowable({
  children,
  extra,
}: {
  readonly children: ReactNode;
  readonly extra: ReactNode;
}) {
  const box = useRef<HTMLDivElement | null>(null);
  const [speed, setSpeed] = useState("1");
  const apply = (value: string) => {
    const video = box.current?.querySelector("video");
    if (!video) return;
    video.playbackRate = Number(value);
    // A video that loads again starts at its default speed.
    video.defaultPlaybackRate = Number(value);
    video.loop = true;
  };
  return (
    <div
      ref={box}
      // Notes on a frame of a card belong in its comment, and `extra` has the button for that.
      className={cn("flex w-full flex-col gap-1.5", extra && "[&_[data-frame-button]]:hidden")}
      onPlayCapture={() => apply(speed)}
    >
      {children}
      <div className="flex flex-wrap items-center gap-2">
        <ToggleGroup
          aria-label="Speed"
          value={[speed]}
          onValueChange={(next) => {
            const picked = next[0];
            if (typeof picked !== "string") return;
            setSpeed(picked);
            apply(picked);
          }}
        >
          {SPEEDS.map((entry) => (
            <Toggle key={entry.value} value={entry.value}>
              {entry.label}
            </Toggle>
          ))}
        </ToggleGroup>
        {extra}
      </div>
    </div>
  );
}
