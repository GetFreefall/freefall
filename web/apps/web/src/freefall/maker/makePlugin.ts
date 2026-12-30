/* oxlint-disable t3code/no-untranslated-copy -- Freefall is ours alone and stays English */
import { createStore } from "zustand/vanilla";

import { openChat } from "../openChat";
import { pluginStore } from "../pluginApi";

export const makerStore = createStore<{ readonly open: boolean }>(() => ({ open: false }));
export const openPluginMaker = () => makerStore.setState({ open: true });
export const closePluginMaker = () => makerStore.setState({ open: false });

export const guideOf = (folder: string) => `${folder}/PLUGINS.md`;

/** The message the agent gets. The rules are in the guide, so the owner can read this in one look. */
export function messageFor(wish: string): string {
  const { folder } = pluginStore.getState().overview;
  // Its first words become the name of the chat.
  return `${wish.trim()}

Make this as a plugin for Freefall, the app we are talking in. Read ${guideOf(folder)} first and put the plugin in its own folder in ${folder}. Test it, and end with its card, so I can switch it on here.`;
}

const WAIT_MS = 10_000;
const LOOK_MS = 150;
/** The page is new, so the message box has to be the same one a few looks in a row. */
const SURE = 3;

/** Writes the message in the chat that has just opened and sends it, unless something was already in it. */
export function sendInNewChat(text: string): Promise<"sent" | "written" | "failed"> {
  return new Promise((resolve) => {
    const until = Date.now() + WAIT_MS;
    let seen: unknown;
    let times = 0;
    const look = () => {
      const chat = openChat();
      const composer = chat?.composer.current;
      times = composer && composer === seen ? times + 1 : 0;
      seen = composer;
      if (!chat || !composer || times < SURE) {
        if (Date.now() < until) setTimeout(look, LOOK_MS);
        else resolve("failed");
        return;
      }
      const empty = composer.readSnapshot().value.trim() === "";
      if (!composer.insertTextAtEnd(text, { ensureLeadingBoundary: true })) {
        resolve("failed");
        return;
      }
      if (!empty) {
        resolve("written");
        return;
      }
      // The text has to be in the draft before it goes.
      setTimeout(() => {
        chat.send();
        resolve("sent");
      }, LOOK_MS);
    };
    setTimeout(look, LOOK_MS);
  });
}
