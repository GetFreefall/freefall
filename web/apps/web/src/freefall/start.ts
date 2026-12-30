import type { AppRouter } from "../router";
import { IS_FREEFALL } from "./mode";

/** Plugins run from the first page until the app goes away. */
export function startFreefall(router: AppRouter): () => void {
  if (!IS_FREEFALL) return () => {};
  let stop = () => {};
  let left = false;
  void import("./runtime").then(({ startPlugins }) => {
    if (!left) stop = startPlugins(router);
  });
  return () => {
    left = true;
    stop();
  };
}
