/* oxlint-disable t3code/no-untranslated-copy -- Freefall is ours alone and stays English */
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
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
import { Input } from "~/components/ui/input";
import { Spinner } from "~/components/ui/spinner";
import { Textarea } from "~/components/ui/textarea";
import { toastManager } from "~/components/ui/toast";
import { ensureLocalApi } from "~/localApi";
import { useAskAgent } from "../askAgent";
import { guideOf } from "../maker/makePlugin";
import { abilitiesOf } from "../market/market";
import { type Plugin, usePlugins } from "../pluginApi";
import {
  type Account,
  canPublish,
  closePublish,
  openPublish,
  pictureAddress,
  pictureFor,
  pictureFrom,
  publishStore,
  readAccount,
  readReady,
  type Ready,
  send,
  signIn,
  signOut,
  takeDrop,
  takeIn,
} from "./publish";

const BY_HAND =
  "https://github.com/getfreefall/marketplace/blob/main/docs/put-it-in-the-marketplace.md#by-hand";
const saidBy = (error: unknown) => (error instanceof Error ? error.message : String(error));
export const publishFailed = (error: unknown) =>
  toastManager.add({ type: "error", title: "That did not work", description: saidBy(error) });
const openPage = (address: string) =>
  void ensureLocalApi().shell.openExternal(address).catch(publishFailed);

/** From a plugin on this computer to one that everybody can add. */
export function PublishDialog() {
  const { open, folder } = useStore(publishStore);
  return (
    <Dialog open={open} onOpenChange={(next) => next || closePublish()}>
      <DialogPopup className="max-w-xl">
        {folder === null ? <Choose /> : <Fill key={folder} folder={folder} />}
      </DialogPopup>
    </Dialog>
  );
}

/** Takes what is dropped on it, and shows that it will. */
export function DropArea({
  label,
  onDrop,
  children,
  className = "",
}: {
  readonly label: string;
  readonly onDrop: (data: DataTransfer) => void;
  readonly children: ReactNode;
  readonly className?: string;
}) {
  const [over, setOver] = useState(false);
  return (
    <section
      aria-label={label}
      className={`rounded-xl border border-dashed transition-colors ${over ? "border-primary bg-primary/8" : ""} ${className}`}
      onDragOver={(event) => {
        event.preventDefault();
        event.stopPropagation();
        setOver(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        event.stopPropagation();
        setOver(false);
        onDrop(event.dataTransfer);
      }}
    >
      {children}
    </section>
  );
}

/** A folder or a .zip from anywhere: first into Freefall, then on to the window. */
export function usePublishDrop() {
  const [busy, setBusy] = useState(false);
  const take = async (read: () => Promise<Blob>) => {
    setBusy(true);
    try {
      openPublish(await takeIn(await read()));
    } catch (error) {
      publishFailed(error);
    }
    setBusy(false);
  };
  return { busy, drop: (data: DataTransfer) => void take(takeDrop(data)), take };
}

function Choose() {
  const { overview } = usePlugins();
  const { busy, drop, take } = usePublishDrop();
  const input = useRef<HTMLInputElement>(null);
  const own = overview.plugins.filter(canPublish);
  return (
    <>
      <DialogHeader>
        <DialogTitle>Put your plugin in the marketplace</DialogTitle>
        <DialogDescription>Then everybody with Freefall can find it and add it.</DialogDescription>
      </DialogHeader>
      <DialogPanel>
        <div className="flex flex-col gap-4 text-sm">
          <DropArea label="Drop your plugin" onDrop={drop} className="px-4 py-9 text-center">
            <p className="font-medium">{busy ? "Reading it…" : "Drag your plugin here"}</p>
            <p className="mb-3 text-muted-foreground">Its folder, or a .zip file</p>
            <input
              ref={input}
              type="file"
              accept=".zip,application/zip"
              aria-label="Plugin file"
              className="hidden"
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = "";
                if (file) void take(async () => file);
              }}
            />
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => input.current?.click()}
            >
              Choose a file
            </Button>
          </DropArea>
          {own.length === 0 ? null : (
            <div className="flex flex-col gap-1.5">
              <h3 className="text-xs font-medium text-muted-foreground">Or one you have here</h3>
              {own.map((plugin) => (
                <OwnPlugin key={plugin.folder} plugin={plugin} />
              ))}
            </div>
          )}
        </div>
      </DialogPanel>
    </>
  );
}

const OwnPlugin = ({ plugin }: { readonly plugin: Plugin }) => (
  <button
    type="button"
    className="flex flex-col rounded-lg border px-3 py-2 text-start outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
    onClick={() => openPublish(plugin.folder)}
  >
    <span className="font-medium">{plugin.name}</span>
    <span className="line-clamp-1 text-xs text-muted-foreground">{plugin.description}</span>
  </button>
);

const MOST_NAME = 40;
const MOST_TEXT = 200;

function Fill({ folder }: { readonly folder: string }) {
  const [ready, setReady] = useState<Ready | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [address, setAddress] = useState<string | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- asks the plugin program when the window opens
  useEffect(() => {
    let gone = false;
    readReady(folder).then(
      (answer) => gone || setReady(answer),
      (error: unknown) => gone || setProblem(saidBy(error)),
    );
    return () => {
      gone = true;
    };
  }, [folder]);
  const again = () => {
    readReady(folder).then(
      (answer) => {
        setReady(answer);
        setProblem(null);
      },
      (error: unknown) => setProblem(saidBy(error)),
    );
  };
  if (address !== null) return <Done address={address} name={ready?.name ?? "Your plugin"} />;
  if (problem !== null || ready === null) {
    return (
      <>
        <DialogHeader>
          <DialogTitle>{problem === null ? "Looking at your plugin…" : "Not yet"}</DialogTitle>
          <DialogDescription>
            {problem ??
              "Whether it works on Windows, Mac and Linux, and has nothing private in it."}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="ghost" onClick={closePublish}>
            Close
          </Button>
          {problem === null ? null : (
            <Button variant="outline" onClick={again}>
              Look again
            </Button>
          )}
        </DialogFooter>
      </>
    );
  }
  return <Form folder={folder} ready={ready} onAgain={again} onSent={(sent) => setAddress(sent)} />;
}

function Form({
  folder,
  ready,
  onAgain,
  onSent,
}: {
  readonly folder: string;
  readonly ready: Ready;
  readonly onAgain: () => void;
  readonly onSent: (address: string) => void;
}) {
  const id = useId();
  const [name, setName] = useState(ready.name);
  const [text, setText] = useState(ready.description);
  const [news, setNews] = useState("");
  const [picture, setPicture] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [account, setAccount] = useAccount();
  const { overview } = usePlugins();
  const askAgent = useAskAgent();
  const ask = (wish: string) => {
    closePublish();
    askAgent(`${wish} It is my Freefall plugin "${ready.name}" in ${folder}.`);
  };
  const missing = [
    ...(picture === null ? ["a picture"] : []),
    ...(name.trim() === "" ? ["a name"] : []),
    ...(text.trim() === "" ? ["a description"] : []),
  ];
  const long = text.trim().length > MOST_TEXT;
  const fine = missing.length === 0 && !long && ready.problems.length === 0;
  const abilities = abilitiesOf(ready);
  const go = async () => {
    if (picture === null || !fine) return;
    setBusy(true);
    try {
      onSent((await send({ folder, name, description: text, news, picture })).address);
    } catch (error) {
      publishFailed(error);
      void readAccount().then(setAccount, () => undefined);
    }
    setBusy(false);
  };
  return (
    <form
      className="contents"
      onSubmit={(event) => {
        event.preventDefault();
        void go();
      }}
    >
      <DialogHeader>
        <DialogTitle>
          {ready.update === null
            ? "Put it in the marketplace"
            : `Update it in the marketplace to ${ready.version}`}
        </DialogTitle>
        <DialogDescription>This is what people see. Change what you like.</DialogDescription>
      </DialogHeader>
      <DialogPanel>
        <div className="flex flex-col gap-4 text-sm">
          <PicturePart folder={folder} ready={ready} picture={picture} onPicture={setPicture} />
          <label className="flex flex-col gap-1.5" htmlFor={`${id}-name`}>
            <span className="font-medium">Name</span>
            <Input
              id={`${id}-name`}
              value={name}
              maxLength={MOST_NAME}
              onChange={(event) => setName(event.currentTarget.value)}
            />
          </label>
          <label className="flex flex-col gap-1.5" htmlFor={`${id}-text`}>
            <span className="flex justify-between gap-2">
              <span className="font-medium">What does it do?</span>
              <span className={`text-xs ${long ? "text-destructive" : "text-muted-foreground"}`}>
                {`${text.trim().length} of ${MOST_TEXT}`}
              </span>
            </span>
            <Textarea
              id={`${id}-text`}
              rows={3}
              placeholder="One sentence for somebody who has never seen it."
              value={text}
              onChange={(event) => setText(event.currentTarget.value)}
            />
          </label>
          {ready.update === null ? null : (
            <label className="flex flex-col gap-1.5" htmlFor={`${id}-news`}>
              <span className="font-medium">What is new? (you can leave this empty)</span>
              <Input
                id={`${id}-news`}
                value={news}
                maxLength={500}
                onChange={(event) => setNews(event.currentTarget.value)}
              />
            </label>
          )}
          {abilities.length === 0 ? null : (
            <div className="text-xs text-muted-foreground">
              <p className="font-medium">People also see that it</p>
              {abilities.map((ability) => (
                <p key={ability} className="wrap-anywhere">
                  {ability}
                </p>
              ))}
            </div>
          )}
          {ready.problems.length === 0 ? null : (
            <div role="alert" className="flex flex-col gap-2 rounded-lg border px-3 py-2.5 text-xs">
              <p className="font-medium">This has to be fixed first</p>
              <ul className="m-0 flex list-disc flex-col gap-1 ps-4 text-muted-foreground">
                {ready.problems.map((line) => (
                  <li key={line} className="wrap-anywhere">
                    {line.replaceAll("`", "")}
                  </li>
                ))}
              </ul>
              <div className="flex gap-2">
                <Button
                  size="xs"
                  variant="outline"
                  onClick={() =>
                    ask(
                      `Read "Ready for the marketplace" in ${guideOf(overview.folder)} and fix this: ${ready.problems.join("; ").replaceAll("`", "")}.`,
                    )
                  }
                >
                  Ask an agent to fix it
                </Button>
                <Button size="xs" variant="ghost" onClick={onAgain}>
                  Look again
                </Button>
              </div>
            </div>
          )}
          {ready.problems.length > 0 ? null : (
            <p className="text-xs text-muted-foreground">
              No good picture or text?{" "}
              <button
                type="button"
                className="cursor-pointer underline underline-offset-2 hover:text-foreground"
                onClick={() =>
                  ask(
                    `Read "Ready for the marketplace" in ${guideOf(overview.folder)}, write a good description and make pictures of it.`,
                  )
                }
              >
                Let an agent make them
              </button>
            </p>
          )}
          <AccountPart account={account} onAccount={setAccount} />
        </div>
      </DialogPanel>
      <DialogFooter>
        <Button variant="ghost" disabled={busy} onClick={closePublish}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy || !fine || !account?.login}>
          {busy ? "Sending…" : missing.length > 0 ? `Give it ${missing[0]} first` : "Send"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function PicturePart({
  folder,
  ready,
  picture,
  onPicture,
}: {
  readonly folder: string;
  readonly ready: Ready;
  readonly picture: string | null;
  readonly onPicture: (picture: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [first] = ready.pictures;
  const [chosen, setChosen] = useState(first ?? null);
  const own = useRef(false);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads the chosen picture from the plugin's folder
  useEffect(() => {
    if (chosen === null) return;
    let gone = false;
    pictureFrom(folder, chosen).then((made) => {
      if (!gone && !own.current) onPicture(made);
    }, publishFailed);
    return () => {
      gone = true;
    };
  }, [folder, chosen, onPicture]);
  const take = (file: File | undefined) => {
    if (!file) return;
    pictureFor(file).then((made) => {
      own.current = true;
      setChosen(null);
      onPicture(made);
    }, publishFailed);
  };
  return (
    <div className="flex flex-col gap-2">
      <DropArea
        label="Picture of the plugin"
        className="relative overflow-hidden bg-muted"
        onDrop={(data) => take(data.files[0])}
      >
        <button
          type="button"
          className="block aspect-[16/9] w-full cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          onClick={() => input.current?.click()}
          onPaste={(event) => take(event.clipboardData.files[0])}
        >
          {picture === null ? (
            <span className="flex flex-col items-center gap-0.5">
              <span className="font-medium">
                {chosen === null ? "Drop a picture of it here" : "Getting the picture…"}
              </span>
              <span className="text-xs text-muted-foreground">
                Or click to choose one. Any size is fine
              </span>
            </span>
          ) : (
            <img src={picture} alt="As people see it" className="size-full object-cover" />
          )}
        </button>
      </DropArea>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        aria-label="Picture file"
        className="hidden"
        onChange={(event) => {
          take(event.currentTarget.files?.[0]);
          event.currentTarget.value = "";
        }}
      />
      <div className="flex flex-wrap items-center gap-2">
        {ready.pictures.length < 2
          ? null
          : ready.pictures.map((name, at) => (
              <button
                key={name}
                type="button"
                aria-label={`Picture ${at + 1}`}
                aria-pressed={chosen === name}
                className="h-11 w-[78px] cursor-pointer overflow-hidden rounded-md border outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset aria-pressed:border-2 aria-pressed:border-primary"
                onClick={() => {
                  own.current = false;
                  setChosen(name);
                }}
              >
                <img src={pictureAddress(folder, name)} alt="" className="size-full object-cover" />
              </button>
            ))}
        <span className="text-xs text-muted-foreground">
          Everybody sees it, so no private chats or names in it.
        </span>
      </div>
    </div>
  );
}

const AGAIN_MS = 2_000;
function useAccount() {
  const [account, setAccount] = useState<Account | null>(null);
  const waits = account === null || account.waiting !== null;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- sees by itself that the owner said yes on GitHub
  useEffect(() => {
    if (!waits) return;
    const ask = () => void readAccount().then(setAccount, () => undefined);
    ask();
    const timer = setInterval(ask, AGAIN_MS);
    return () => clearInterval(timer);
  }, [waits]);
  return [account, setAccount] as const;
}

/** GitHub keeps the plugins, so somebody there has to be the maker. */
function AccountPart({
  account,
  onAccount,
}: {
  readonly account: Account | null;
  readonly onAccount: (account: Account) => void;
}) {
  const [busy, setBusy] = useState(false);
  const run = (work: Promise<Account>) => {
    setBusy(true);
    void work.then(onAccount, publishFailed).finally(() => setBusy(false));
  };
  if (account === null) {
    return (
      <p role="status" className="flex items-center gap-2 text-xs text-muted-foreground">
        <Spinner className="size-3.5" />
        Looking who you are on GitHub…
      </p>
    );
  }
  if (account.login !== null) {
    return (
      <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
        <span>
          People see that it is made by <b className="text-foreground">{account.login}</b>, your
          name on GitHub.
        </span>
        {account.canSignIn ? (
          <button
            type="button"
            className="cursor-pointer underline underline-offset-2 hover:text-foreground"
            onClick={() => run(signOut())}
          >
            Somebody else
          </button>
        ) : null}
      </p>
    );
  }
  const { waiting } = account;
  if (waiting !== null) {
    return (
      <div className="flex flex-col gap-2 rounded-lg border px-3 py-2.5">
        <p className="font-medium">Type this code on GitHub</p>
        <div className="flex flex-wrap items-center gap-3">
          <code className="text-xl font-semibold tracking-widest select-all">{waiting.code}</code>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              void navigator.clipboard?.writeText(waiting.code).catch(() => undefined);
              openPage(waiting.address);
            }}
          >
            Copy it and open GitHub
          </Button>
        </div>
        <p role="status" className="flex items-center gap-2 text-xs text-muted-foreground">
          <Spinner className="size-3.5" />
          This goes on by itself when you are done there.
        </p>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2 rounded-lg border px-3 py-2.5">
      <p>
        <span className="font-medium">Your name as the maker</span>
        <span className="block text-xs text-muted-foreground">
          {account.canSignIn
            ? "The marketplace is on GitHub, so you sign in there once. An account is free."
            : "This Freefall cannot sign in to GitHub yet. A newer one can, or follow the steps there."}
        </span>
      </p>
      {account.problem === null ? null : (
        <p role="alert" className="text-xs text-destructive">{`${account.problem}.`}</p>
      )}
      <div className="flex flex-wrap gap-2">
        {account.canSignIn ? (
          <Button size="sm" variant="outline" disabled={busy} onClick={() => run(signIn())}>
            {busy ? "One moment…" : "Sign in with GitHub"}
          </Button>
        ) : (
          <Button size="sm" variant="outline" onClick={() => openPage(BY_HAND)}>
            Do it on GitHub
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={() => openPage("https://github.com/signup")}>
          Make an account
        </Button>
      </div>
    </div>
  );
}

const Done = ({ address, name }: { readonly address: string; readonly name: string }) => (
  <>
    <DialogHeader>
      <DialogTitle>{`${name} is on its way`}</DialogTitle>
      <DialogDescription>
        A person looks at every plugin first. After that everybody finds it under Browse. You see
        there how far it is.
      </DialogDescription>
    </DialogHeader>
    <DialogFooter>
      <Button variant="ghost" onClick={() => openPage(address)}>
        See it on GitHub
      </Button>
      <Button onClick={closePublish}>Done</Button>
    </DialogFooter>
  </>
);
