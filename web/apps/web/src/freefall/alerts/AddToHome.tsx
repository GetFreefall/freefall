/* oxlint-disable t3code/no-untranslated-copy -- Freefall is ours alone and stays English */
import { type ReactNode, useEffect } from "react";

import { StandalonePage, StandalonePageHeader } from "~/components/ui/standalone-page";

const ShareIcon = () => (
  <svg
    viewBox="0 0 24 24"
    aria-label="Share"
    role="img"
    className="mx-0.5 inline size-5 align-[-0.3em] text-primary"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.7"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M12 15V3.5M8 7l4-3.5L16 7M8 10.5H6.5A1.5 1.5 0 0 0 5 12v7a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19v-7a1.5 1.5 0 0 0-1.5-1.5H16" />
  </svg>
);

export const Step = ({ at, children }: { readonly at: number; readonly children: ReactNode }) => (
  <li className="flex gap-3">
    <span
      aria-hidden
      className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium"
    >
      {at}
    </span>
    <span className="min-w-0 pt-0.5">{children}</span>
  </li>
);

/** What an iPhone shows after the QR code: how to get Freefall on the home screen. */
export function AddToHome({ token }: { readonly token: string }) {
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the icon opens what stands in the head of the page
  useEffect(() => {
    // The icon signs in by itself: it does not know the browser's sign-in.
    document
      .querySelector<HTMLLinkElement>("link[rel=manifest]")
      ?.setAttribute("href", `/freefall-phone.webmanifest?token=${encodeURIComponent(token)}`);
  }, [token]);
  return (
    <StandalonePage>
      <StandalonePageHeader
        title="Put Freefall on your phone"
        description="It gets its own icon, and can send you alerts."
      />
      <ol className="mt-6 flex flex-col gap-4 text-base">
        <Step at={1}>
          Tap <ShareIcon /> in the bar of the browser. No <ShareIcon />? It is behind the button
          with the three dots.
        </Step>
        <Step at={2}>
          Choose <b className="font-semibold">Add to Home Screen</b>. It can be further down.
        </Step>
        <Step at={3}>Open Freefall from its new icon, within 5 minutes.</Step>
      </ol>
    </StandalonePage>
  );
}
