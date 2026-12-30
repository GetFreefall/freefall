import type { ScopedThreadRef } from "@t3tools/contracts";

import type { ComposerHandleRef } from "~/composerHandleContext";

interface OpenChat {
  readonly threadRef: ScopedThreadRef | null;
  readonly composer: ComposerHandleRef;
  /** Sends what stands in the message box. */
  readonly send: () => void;
}

const open: OpenChat[] = [];

/** The chat in front, for plugins that write in it or open a tab beside it. */
export const openChat = (): OpenChat | undefined => open.at(-1);

export function rememberOpenChat(chat: OpenChat): () => void {
  open.push(chat);
  return () => void open.splice(open.indexOf(chat), 1);
}
