/**
 * Freefall has no T3 Connect. Upstream asks here whether there is one before it links, signs in or
 * offers it, and no build value or environment variable turns it on.
 */
export function readBuildTimeValue(value: string | undefined): string {
  return typeof value === "undefined" ? "" : value.trim();
}

export const buildTimeRelayUrl = "";
export const buildTimeClerkPublishableKey = "";
export const buildTimeClerkCliOAuthClientId = "";

export const hasCloudPublicConfig: boolean = false;
