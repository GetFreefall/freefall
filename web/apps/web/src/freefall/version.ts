import { APP_VERSION } from "~/branding";
import { useDesktopUpdateState } from "~/state/desktopUpdate";
import { IS_FREEFALL } from "./mode";

/** The T3 Code that Freefall was made from. The server and `APP_VERSION` go by its numbers. */
export const BASED_ON = "0.1.17";
export const FREEFALL_REPOSITORY = "getfreefall/freefall";
export const FREEFALL_DOWNLOADS = `https://github.com/${FREEFALL_REPOSITORY}/releases/latest`;

/** The version a user knows: that of the installed app. A browser or phone only knows `APP_VERSION`. */
export function useShownVersion(): string {
  const state = useDesktopUpdateState();
  return (IS_FREEFALL && state?.currentVersion) || APP_VERSION;
}
