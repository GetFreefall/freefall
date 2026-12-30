/* oxlint-disable t3code/no-untranslated-copy -- Freefall is ours alone and stays English */
import { useNavigateToMainApp } from "~/components/sidebar/mainAppLocation";
import { toastManager } from "~/components/ui/toast";
import { openChat } from "./openChat";

/** Goes back to the chat, when it is not there already, and leaves the beginning of a message there. */
export function useAskAgent() {
  const back = useNavigateToMainApp();
  return (text: string) => {
    const write = () =>
      openChat()?.composer.current?.insertTextAtEnd(text, { ensureLeadingBoundary: true }) === true;
    if (write()) return;
    void back();
    const until = Date.now() + 5_000;
    const again = () => {
      if (write()) return;
      if (Date.now() < until) setTimeout(again, 150);
      else {
        toastManager.add({
          type: "error",
          title: "That did not work",
          description: "Open a chat first, then try again.",
        });
      }
    };
    // The page it came from still has to appear.
    setTimeout(again, 250);
  };
}
