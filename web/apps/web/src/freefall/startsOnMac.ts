import { useEffect } from "react";

import { isElectron } from "~/env";
import { isMacPlatform } from "~/lib/utils";
import { type EnvironmentPresentation, usePrimaryEnvironmentId } from "~/state/environments";
import { IS_FREEFALL } from "./mode";

/** The servers that have answered since this window opened. */
const answered = new Set<string>();

/** The pill has room for one short sentence. */
const WORDS = "Freefall is starting. If macOS asks something, click Allow";

/**
 * After an update macOS asks again whether Freefall may open the owner's folders. Until somebody
 * clicks, its server stands still and all the page sees is a server that does not answer.
 */
export function useStartsOnMac(environment: EnvironmentPresentation | null): string | null {
  const own = usePrimaryEnvironmentId();
  const id = environment?.environmentId;
  const connected = environment?.connection.phase === "connected";
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- remembers it for every chat that opens later
  useEffect(() => {
    if (connected && id) answered.add(id);
  }, [connected, id]);
  return IS_FREEFALL &&
    isElectron &&
    isMacPlatform(navigator.platform) &&
    id !== undefined &&
    id === own &&
    !answered.has(id)
    ? WORDS
    : null;
}
