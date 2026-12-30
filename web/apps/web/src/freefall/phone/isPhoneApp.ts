import { isElectron } from "~/env";
import { IS_FREEFALL } from "../mode";

/**
 * Opened from its icon on the home screen of a phone. In a tab of a browser Freefall stays as it
 * is: there the browser has its own bars and its own way back.
 */
export const IS_PHONE_APP =
  IS_FREEFALL &&
  !isElectron &&
  typeof window !== "undefined" &&
  ((navigator as { standalone?: boolean }).standalone === true ||
    window.matchMedia?.("(display-mode: standalone)").matches === true) &&
  window.matchMedia("(pointer: coarse)").matches;

/** Text and everything measured in it: a phone is read from further away than its size says. */
export const PHONE_TEXT_SCALE = IS_PHONE_APP ? 1.125 : 1;
