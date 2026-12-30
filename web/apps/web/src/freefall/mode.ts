/**
 * Our own desktop app shares this source with the frontend we load into T3 Code. Everything that is
 * only for the app hangs on this; it is a constant at build time, so the other build has none of it.
 */
export const IS_FREEFALL = import.meta.env.VITE_FREEFALL === "1";

// The app's build swaps the original name for ours in every text. The hard space keeps this one.
export const T3_NAME = "T3\u00A0Code";
