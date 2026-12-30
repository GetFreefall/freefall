import type { ScopedThreadRef } from "@t3tools/contracts";
import { useEffect } from "react";

import type { ComposerHandleRef } from "~/composerHandleContext";
import { useBuiltInOn } from "./builtIn";
import { DitherGlow } from "./DitherGlow";
import { rememberOpenChat } from "./openChat";

/** What Freefall adds to every chat: the glow, and the way in for plugins. */
export default function ChatExtras({
  threadRef,
  composer,
  composerElement,
  working,
  onSend,
}: {
  readonly threadRef: ScopedThreadRef | null;
  readonly composer: ComposerHandleRef;
  readonly composerElement: HTMLElement | null;
  readonly working: boolean;
  readonly onSend: () => unknown;
}) {
  const glow = useBuiltInOn("glow");
  const environmentId = threadRef?.environmentId;
  const threadId = threadRef?.threadId;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- plugins ask outside of React which chat is open
  useEffect(
    () =>
      rememberOpenChat({
        threadRef: environmentId && threadId ? { environmentId, threadId } : null,
        composer,
        send: () => void onSend(),
      }),
    [environmentId, threadId, composer, onSend],
  );
  return glow ? <DitherGlow composer={composerElement} working={working} /> : null;
}
