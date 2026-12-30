import { peekPairingTokenFromUrl } from "~/environments/primary";
import { IS_FREEFALL } from "../mode";
import { IS_PHONE_APP } from "../phone/isPhoneApp";

/** An iPhone only allows alerts for a page on its home screen. It opened our link in a browser. */
function readToken(): string | null {
  if (!IS_FREEFALL || typeof window === "undefined") return null;
  const { pathname, searchParams } = new URL(window.location.href);
  if (pathname !== "/pair" || !searchParams.has("phone")) return null;
  // Only an iPhone or iPad says whether it is on the home screen this way.
  if ((navigator as { standalone?: boolean }).standalone !== false) return null;
  return peekPairingTokenFromUrl();
}

/** The key for the icon on the home screen. Kept unused here: it works one time. */
export const HOME_SCREEN_TOKEN = readToken();

const USED_KEY = "freefall:used-key";
/**
 * The icon opens the same link every time, but its key works once. After that it is only the way
 * in; without this the page would ask for a new key at each start.
 */
function readIconKey(): string | null {
  if (!IS_PHONE_APP || window.location.pathname !== "/pair") return null;
  const token = peekPairingTokenFromUrl();
  if (token === null || token !== localStorage.getItem(USED_KEY)) return token;
  window.history.replaceState(null, "", "/");
  return null;
}
const iconKey = readIconKey();

export function iconSignedIn() {
  if (iconKey !== null) localStorage.setItem(USED_KEY, iconKey);
}
