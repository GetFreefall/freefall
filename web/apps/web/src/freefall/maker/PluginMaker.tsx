/* oxlint-disable t3code/no-untranslated-copy -- Freefall is ours alone and stays English */
import { useState } from "react";
import { useStore } from "zustand";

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
import { Textarea } from "~/components/ui/textarea";
import { toastManager } from "~/components/ui/toast";
import { useScratchProject } from "~/hooks/useScratchProject";
import { usePrimaryEnvironmentId } from "~/state/environments";
import { closePluginMaker, makerStore, messageFor, sendInNewChat } from "./makePlugin";

const EXAMPLES = [
  { name: "Work timer", wish: "A tab beside the chat that shows how long I worked today." },
  { name: "To-do list", wish: "A to-do list beside the chat that stays when I close the app." },
  { name: "Color picker", wish: "A card in the chat with colors, so I can click the one I want." },
  { name: "Quiet look", wish: "A calmer look: softer colors, rounder corners, less lines." },
] as const;

/** Say what you want, and an agent builds it in a chat of its own. */
export function PluginMaker() {
  const open = useStore(makerStore, (state) => state.open);
  return (
    <Dialog open={open} onOpenChange={(next) => next || closePluginMaker()}>
      <DialogPopup className="max-w-lg">
        <Wish />
      </DialogPopup>
    </Dialog>
  );
}

function Wish() {
  const [wish, setWish] = useState("");
  const environmentId = usePrimaryEnvironmentId();
  const { startScratchThread } = useScratchProject();
  const make = async () => {
    if (wish.trim() === "" || environmentId === null) return;
    const text = messageFor(wish);
    closePluginMaker();
    // It says by itself why no chat could be started.
    if (!(await startScratchThread(environmentId))) return;
    const result = await sendInNewChat(text);
    if (result === "failed") {
      await navigator.clipboard?.writeText(text).catch(() => undefined);
      toastManager.add({
        type: "error",
        title: "The new chat did not open",
        description: "What you wrote is copied. Paste it in a new chat.",
      });
    }
  };
  return (
    <form
      className="contents"
      onSubmit={(event) => {
        event.preventDefault();
        void make();
      }}
    >
      <DialogHeader>
        <DialogTitle>Make a plugin</DialogTitle>
        <DialogDescription>
          Say what you want. An agent builds it and shows it to you, and you switch it on.
        </DialogDescription>
      </DialogHeader>
      <DialogPanel>
        <div className="flex flex-col gap-3">
          <Textarea
            autoFocus
            rows={4}
            aria-label="What the plugin should do"
            placeholder="A timer that shows how long each chat worked"
            value={wish}
            onChange={(event) => setWish(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                event.preventDefault();
                void make();
              }
            }}
          />
          <div className="flex flex-wrap gap-1.5">
            {EXAMPLES.map((example) => (
              <Button
                key={example.name}
                size="xs"
                variant="outline"
                onClick={() => setWish(example.wish)}
              >
                {example.name}
              </Button>
            ))}
          </div>
        </div>
      </DialogPanel>
      <DialogFooter>
        <Button variant="ghost" onClick={closePluginMaker}>
          Cancel
        </Button>
        <Button type="submit" disabled={wish.trim() === "" || environmentId === null}>
          Make it
        </Button>
      </DialogFooter>
    </form>
  );
}
