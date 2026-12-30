/* oxlint-disable t3code/no-untranslated-copy -- Freefall is ours alone and stays English */
import { useEffect, useState } from "react";

import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { toastManager } from "~/components/ui/toast";
import {
  marketPicture,
  type MarketPlugin,
  readMarket,
  tellPlugins,
  usePlugins,
} from "../pluginApi";
import { SentPlugins } from "../publish/SentPlugins";
import { abilitiesOf, addFromMarket, searchMarket, stateOf } from "./market";

const failed = (error: unknown) =>
  toastManager.add({
    type: "error",
    title: "That did not work",
    description: error instanceof Error ? error.message : String(error),
  });

/** Settings > Plugins > Browse: the plugins of other people, looked at before they are in here. */
export function Browse() {
  const [round, setRound] = useState(0);
  return (
    <div className="flex flex-col gap-4">
      <SentPlugins />
      <Shop key={round} onAgain={() => setRound(round + 1)} />
    </div>
  );
}

function Shop({ onAgain }: { readonly onAgain: () => void }) {
  const [found, setFound] = useState<Awaited<ReturnType<typeof readMarket>> | null>(null);
  const [words, setWords] = useState("");
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- asks the marketplace when somebody opens this
  useEffect(() => {
    let gone = false;
    readMarket().then(
      (answer) => gone || setFound(answer),
      (error: Error) => gone || setFound({ plugins: [], problem: error.message }),
    );
    return () => {
      gone = true;
    };
  }, []);
  if (found === null) return <Quiet>Looking…</Quiet>;
  const shown = searchMarket(found.plugins, words);
  return (
    <div className="flex flex-col gap-4">
      {found.problem === null ? null : (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm text-muted-foreground"
        >
          {found.problem}.
          <Button size="xs" variant="outline" onClick={onAgain}>
            Try again
          </Button>
        </div>
      )}
      {found.plugins.length === 0 ? null : (
        <>
          <Input
            type="search"
            aria-label="Search plugins"
            placeholder="Search plugins"
            value={words}
            onChange={(event) => setWords(event.currentTarget.value)}
          />
          {shown.length === 0 ? <Quiet>No plugin like that yet.</Quiet> : null}
          <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(min(100%,17rem),1fr))] gap-4 p-0">
            {shown.map((plugin) => (
              <MarketCard key={plugin.id} plugin={plugin} />
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">
            A person looks at every plugin before it is here. A plugin still has all rights of
            Freefall on your computer, so only add what you trust.
          </p>
        </>
      )}
    </div>
  );
}

const Quiet = ({ children }: { readonly children: string }) => (
  <p className="py-8 text-center text-sm text-muted-foreground">{children}</p>
);

function MarketCard({ plugin }: { readonly plugin: MarketPlugin }) {
  const { overview } = usePlugins();
  const [busy, setBusy] = useState(false);
  const [noPicture, setNoPicture] = useState(plugin.picture === null);
  const state = stateOf(plugin, overview.plugins);
  const on = overview.on[plugin.id] === true;
  const mine = overview.plugins.find(({ id }) => id === plugin.id);
  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    await work().catch(failed);
    setBusy(false);
  };
  const add = () =>
    run(async () => {
      const isOn = await addFromMarket(plugin.id);
      toastManager.add({
        type: "success",
        title: `${plugin.name} ${plugin.version} is in Freefall`,
        description: isOn ? "It is on." : "Switch it on when you want to use it.",
      });
    });
  const switchTo = (next: boolean) => run(() => tellPlugins("switch", { id: plugin.id, on: next }));
  return (
    <li className="flex flex-col overflow-hidden rounded-xl border bg-card">
      <div className="aspect-[16/9] border-b bg-muted">
        {noPicture ? null : (
          <img
            src={marketPicture(plugin)}
            alt=""
            loading="lazy"
            className="size-full object-cover"
            onError={() => setNoPicture(true)}
          />
        )}
      </div>
      <div className="flex flex-1 flex-col gap-2 p-3.5 text-sm">
        <div>
          <h3 className="m-0 text-sm font-medium">{plugin.name}</h3>
          <p className="m-0 text-xs text-muted-foreground">
            {`by ${plugin.maker}, version ${plugin.version}`}
          </p>
        </div>
        <p className="m-0 text-muted-foreground">{plugin.description}</p>
        <ul className="m-0 flex list-none flex-col gap-0.5 p-0 text-xs text-muted-foreground">
          {abilitiesOf(plugin).map((ability) => (
            <li key={ability} className="flex gap-1.5 wrap-anywhere">
              <span aria-hidden className="mt-1.5 size-1 shrink-0 rounded-full bg-warning" />
              {ability}
            </li>
          ))}
        </ul>
        <div className="mt-auto flex items-center gap-2 pt-1.5">
          {state === "add" || state === "update" ? (
            <Button size="xs" disabled={busy} onClick={() => void add()}>
              {busy ? "Adding…" : state === "add" ? "Add" : `Update to ${plugin.version}`}
            </Button>
          ) : null}
          {(state === "have" || state === "update") && !mine?.error ? (
            <Button
              size="xs"
              variant={on || state === "update" ? "outline" : "default"}
              disabled={busy}
              onClick={() => void switchTo(!on)}
            >
              {on ? "Switch off" : "Switch on"}
            </Button>
          ) : null}
          {state === "own" ? (
            <span className="text-xs text-muted-foreground">You have your own with this name</span>
          ) : null}
        </div>
      </div>
    </li>
  );
}
