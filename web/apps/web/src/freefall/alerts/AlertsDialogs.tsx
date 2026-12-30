/* oxlint-disable t3code/no-untranslated-copy -- Freefall is ours alone and stays English */
import { useNavigate } from "@tanstack/react-router";
import { AuthStandardClientScopes, type EnvironmentId } from "@t3tools/contracts";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { type ReactNode, useEffect, useEffectEvent, useState } from "react";
import { useStore } from "zustand";

import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "~/components/ui/dialog";
import { QRCodeSvg } from "~/components/ui/qr-code";
import { Spinner } from "~/components/ui/spinner";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { ensureLocalApi } from "~/localApi";
import { authEnvironment } from "~/state/auth";
import { usePrimaryEnvironmentId } from "~/state/environments";
import { useAtomCommand } from "~/state/use-atom-command";
import { useBuiltInOn } from "../builtIn";
import { usePlugins } from "../pluginApi";
import { Step } from "./AddToHome";
import { alertsFailed, useAlerts } from "./AlertsSettings";
import {
  alertsStore,
  CAN_ALERT,
  IS_PHONE,
  keepPhone,
  notNow,
  phoneChoice,
  setUpPhone,
  type SafeAddress,
  tellAlerts,
  tellHere,
  turnOnHere,
} from "./alerts";

export function AlertsDialogs() {
  const on = useBuiltInOn("alerts");
  const { reachable } = usePlugins();
  const open = useStore(alertsStore, (state) => state.settingUp);
  if (!on) return null;
  return (
    <>
      <Dialog open={open} onOpenChange={setUpPhone}>
        <DialogPopup className="max-w-md">
          <SetUp />
        </DialogPopup>
      </Dialog>
      {IS_PHONE ? null : <Here />}
      {CAN_ALERT && reachable ? <OnPhone /> : null}
    </>
  );
}

function Here() {
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- listens to the whole window while alerts are on
  useEffect(tellHere, []);
  return null;
}

/** Asks once whether this phone wants alerts, and opens the chat of an alert that was tapped. */
function OnPhone() {
  const [asking, setAsking] = useState(() => phoneChoice() === null);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const opened = useEffectEvent((href: string) => void navigate({ href }));
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- news from the program on the phone that shows the alerts
  useEffect(() => {
    void keepPhone().catch(() => undefined);
    const listening = new AbortController();
    navigator.serviceWorker.addEventListener(
      "message",
      ({ data }: MessageEvent<{ readonly freefallOpen?: unknown } | null>) => {
        const href = data?.freefallOpen;
        if (typeof href === "string" && /^\/(?!\/)/.test(href)) opened(href);
      },
      { signal: listening.signal },
    );
    navigator.serviceWorker.startMessages();
    return () => listening.abort();
  }, []);
  const no = () => {
    notNow();
    setAsking(false);
  };
  return (
    <Dialog open={asking} onOpenChange={(next) => next || no()}>
      <DialogPopup className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Alerts on this phone?</DialogTitle>
          <DialogDescription>
            You hear it when a chat is done or needs you, also while Freefall is closed.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="ghost" onClick={no}>
            Not now
          </Button>
          <Button
            disabled={busy}
            onClick={() => {
              setBusy(true);
              turnOnHere()
                .then(() => setAsking(false), alertsFailed)
                .finally(() => setBusy(false));
            }}
          >
            {busy ? "Turning on…" : "Turn on"}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

const AGAIN_MS = 4_000;
/** From nothing to a phone with alerts. Every step goes on by itself. */
function SetUp() {
  const alerts = useAlerts();
  // The phones from before this window: a new one means that it worked.
  const [before] = useState(() => new Set(alerts?.phones.map(({ id }) => id)));
  const open = () => void tellAlerts("open").catch(alertsFailed);
  const start = useEffectEvent(open);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- opening the window starts the first step
  useEffect(() => start(), []);
  // After "failed" the owner reads what is wrong first, and presses Try again.
  const goesOn = alerts !== null && alerts.address.kind !== "failed";
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- sees by itself that Tailscale is there, on or allowed
  useEffect(() => {
    if (!goesOn) return;
    const timer = setInterval(() => void tellAlerts("open").catch(() => undefined), AGAIN_MS);
    return () => clearInterval(timer);
  }, [goesOn]);
  const added = alerts?.phones.find(({ id }) => !before.has(id));
  return (
    <>
      <DialogHeader>
        <DialogTitle>{added ? `${added.name} gets alerts` : "Alerts on your phone"}</DialogTitle>
        <DialogDescription>
          {added
            ? "It just got the first one. Your computer has to be on for the next ones."
            : "When a chat is done or needs you. You set this up one time."}
        </DialogDescription>
      </DialogHeader>
      {added || !alerts ? null : (
        <DialogPanel>
          <Now address={alerts.address} onAgain={open} />
        </DialogPanel>
      )}
      <DialogFooter>
        {added ? (
          <Button variant="outline" onClick={() => void tellAlerts("test").catch(alertsFailed)}>
            Send a test
          </Button>
        ) : null}
        <Button variant={added ? "default" : "ghost"} onClick={() => setUpPhone(false)}>
          {added ? "Done" : "Close"}
        </Button>
      </DialogFooter>
    </>
  );
}

const Busy = ({ children }: { readonly children: ReactNode }) => (
  <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
    <Spinner className="size-4" />
    {children}
  </p>
);

function useOpenPage() {
  const [failed, setFailed] = useState(false);
  const open = (href: string) => {
    ensureLocalApi()
      .shell.openExternal(href)
      .then(
        () => setFailed(false),
        () => setFailed(true),
      );
  };
  return { open, failed };
}

const Part = ({
  at,
  title,
  children,
}: {
  readonly at: 1 | 2 | 3;
  readonly title: string;
  readonly children: ReactNode;
}) => (
  <div className="flex flex-col gap-4 text-sm">
    <div>
      <p className="text-xs text-muted-foreground">{`Step ${at} of 3`}</p>
      <h3 className="font-medium">{title}</h3>
    </div>
    {children}
  </div>
);

/** Completes "sign in …". Tailscale writes an account of GitHub as name@github. */
function Account({ name }: { readonly name: string }) {
  if (name === "") return "with the same account as on this computer";
  const [, user, service] = /^(.+)@(github|passkey)$/.exec(name) ?? [];
  const who = <b className="font-medium wrap-anywhere">{user ?? name}</b>;
  if (service === undefined) return <>as {who}</>;
  return (
    <>
      with {service === "github" ? "GitHub" : "your passkey"}, as {who}
    </>
  );
}

function Now({
  address,
  onAgain,
}: {
  readonly address: SafeAddress;
  readonly onAgain: () => void;
}) {
  switch (address.kind) {
    case "off":
    case "checking":
      return <Busy>Looking for Tailscale…</Busy>;
    case "missing":
      return <GetTailscale />;
    case "stopped":
      return (
        <Part at={1} title="Switch Tailscale on">
          <p>
            Tailscale is on this computer, but it is off or not signed in.{" "}
            {address.canOpen
              ? "Open it, sign in if it asks, and switch it on."
              : "Start it with “sudo tailscale up”."}
          </p>
          {address.canOpen ? (
            <Button
              className="self-start"
              onClick={() => void tellAlerts("tailscale").catch(alertsFailed)}
            >
              Open Tailscale
            </Button>
          ) : null}
          <Busy>Goes on by itself when Tailscale is on…</Busy>
        </Part>
      );
    case "allow":
      return <Allow address={address} />;
    case "preparing":
      return (
        <Part at={2} title="Say yes to a safe address">
          <Busy>Making the address. The first time takes a minute or two…</Busy>
        </Part>
      );
    case "failed":
      return (
        <div className="flex flex-col items-start gap-3 text-sm">
          <p className="break-words">{address.problem}</p>
          <Button variant="outline" onClick={onAgain}>
            Try again
          </Button>
        </div>
      );
    case "ready":
      return <Scan address={address} />;
  }
}

const DOWNLOAD = "https://tailscale.com/download";
function GetTailscale() {
  const page = useOpenPage();
  return (
    <Part at={1} title="Get Tailscale on this computer">
      <p>
        Tailscale is a free app that connects your phone to this computer, and nobody else. Install
        it and sign in. Any account will do, as long as you use the same one on your phone.
      </p>
      <Button className="self-start" onClick={() => page.open(DOWNLOAD)}>
        Get Tailscale
      </Button>
      {page.failed ? <CopyLink href={DOWNLOAD} /> : null}
      <Busy>Goes on by itself when Tailscale is there…</Busy>
    </Part>
  );
}

/** For when the browser does not open, or to send it to somebody. */
function CopyLink({ href }: { readonly href: string }) {
  const { copyToClipboard, isCopied } = useCopyToClipboard();
  return (
    <Button
      size="sm"
      variant="outline"
      className="self-start"
      onClick={() => copyToClipboard(href)}
    >
      {isCopied ? "Copied" : "Copy the link"}
    </Button>
  );
}

const SIGN_OUT = "https://login.tailscale.com/logout";
/** The page where the same is allowed by hand. */
const SETTINGS = "https://login.tailscale.com/admin/dns";

const Help = ({ title, children }: { readonly title: string; readonly children: ReactNode }) => (
  <div className="flex flex-col gap-2 rounded-lg border p-3">
    <h4 className="font-medium">{title}</h4>
    {children}
  </div>
);

function Allow({ address }: { readonly address: Extract<SafeAddress, { kind: "allow" }> }) {
  const page = useOpenPage();
  const [byHand, setByHand] = useState(false);
  if (!address.mayAllow) {
    return (
      <Part at={2} title="Ask for a safe address">
        <p>
          Somebody else runs your Tailscale network. Send them this link and ask them to turn on
          HTTPS. A phone only takes alerts from an address that has it.
        </p>
        <CopyLink href={address.url} />
        <Busy>Goes on by itself after their yes. Takes long? Open this window again then.</Busy>
      </Part>
    );
  }
  return (
    <Part at={2} title="Say yes to a safe address">
      <ol className="flex flex-col gap-3">
        <Step at={1}>
          Open Tailscale’s page. If it asks, sign in <Account name={address.account} />.
        </Step>
        <Step at={2}>Turn on HTTPS there.</Step>
        <Step at={3}>Come back here. The code for your phone comes by itself.</Step>
      </ol>
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => page.open(address.url)}>Open Tailscale’s page</Button>
        {byHand || page.failed ? null : (
          <Button variant="ghost" onClick={() => setByHand(true)}>
            I get an error
          </Button>
        )}
      </div>
      {page.failed ? (
        <Help title="Your browser did not open">
          <p>Copy the link and open it in your browser yourself.</p>
          <CopyLink href={address.url} />
        </Help>
      ) : byHand ? (
        <>
          <Help title="“Error 404, node not found”">
            <p>
              Your browser is signed in to Tailscale with another account than this computer. Sign
              out there, open Tailscale’s page again, and sign in <Account name={address.account} />
              .
            </p>
            <Button
              size="sm"
              variant="outline"
              className="self-start"
              onClick={() => page.open(SIGN_OUT)}
            >
              Sign out in the browser
            </Button>
          </Help>
          <Help title="Something else">
            <p>
              Do it in Tailscale’s settings, with the same account:{" "}
              {address.names
                ? "scroll down to “HTTPS Certificates” and press “Enable HTTPS”."
                : "press “Enable MagicDNS”, then “Enable HTTPS” further down."}
            </p>
            <Button
              size="sm"
              variant="outline"
              className="self-start"
              onClick={() => page.open(SETTINGS)}
            >
              Open the settings
            </Button>
          </Help>
        </>
      ) : null}
      <Busy>Waiting for your yes…</Busy>
      <p className="text-xs text-muted-foreground">
        Only your own devices can open the address. The name of this computer does get into a public
        list, as with every safe address.
      </p>
    </Part>
  );
}

/** A link signs in one phone and works for 5 minutes, so a new one comes in time. */
const FRESH_MS = 4 * 60_000;

type Key = { readonly token: string } | { readonly problem: string };

function useSignInKey(environmentId: EnvironmentId | null): Key | undefined {
  const create = useAtomCommand(authEnvironment.createPairingCredential, { reportFailure: false });
  const [key, setKey] = useState<Key>();
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the server gives the key, and a new one before it ends
  useEffect(() => {
    if (environmentId === null) return;
    const renew = async () => {
      const result = await create({
        environmentId,
        input: { label: "Phone", scopes: [...AuthStandardClientScopes] },
      });
      if (result._tag === "Success") return setKey({ token: result.value.credential });
      const error = squashAtomCommandFailure(result);
      setKey({ problem: error instanceof Error ? error.message : "No link for the phone" });
    };
    void renew();
    const timer = setInterval(() => void renew(), FRESH_MS);
    return () => clearInterval(timer);
  }, [create, environmentId]);
  return key;
}

function Scan({ address }: { readonly address: Extract<SafeAddress, { kind: "ready" }> }) {
  const key = useSignInKey(usePrimaryEnvironmentId());
  const { copyToClipboard, isCopied } = useCopyToClipboard();
  if (key === undefined) return <Busy>Making a link for your phone…</Busy>;
  if ("problem" in key) return <p className="text-sm text-destructive">{key.problem}</p>;
  const link = `${address.address}/pair?phone=1#${new URLSearchParams({ token: key.token })}`;
  return (
    <Part at={3} title="Scan this with your phone">
      <div className="flex flex-col items-center gap-2">
        <div className="w-fit rounded-xl bg-white p-3">
          <QRCodeSvg value={link} size={188} level="M" title="Link for your phone" />
        </div>
        <Button size="xs" variant="ghost" onClick={() => copyToClipboard(link)}>
          {isCopied ? "Copied" : "Copy the link instead"}
        </Button>
      </div>
      <ol className="flex flex-col gap-3">
        <Step at={1}>
          {address.phone ? (
            "Open Tailscale on your phone and switch it on."
          ) : (
            <>
              Get Tailscale from your phone’s app store and sign in{" "}
              <Account name={address.account} />.
            </>
          )}
        </Step>
        <Step at={2}>Scan the code with the camera and open the link.</Step>
        <Step at={3}>Do what the phone says, and tap “Turn on”.</Step>
      </ol>
      <p className="text-xs text-muted-foreground">
        The link does not open? Then Tailscale is off on the phone, or signed in with another
        account.
      </p>
      <p className="text-xs text-muted-foreground">
        A phone that asks for a token again, after a month, gets this one:{" "}
        <code className="select-all text-foreground">{key.token}</code>
      </p>
      <p className="text-xs text-muted-foreground">
        Alerts go through Apple or Google, like those of every app. They are locked: only your phone
        can read them.
      </p>
    </Part>
  );
}
