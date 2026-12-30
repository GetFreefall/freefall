/* oxlint-disable t3code/no-untranslated-copy -- Freefall is ours alone and stays English */
import * as Schema from "effect/Schema";
import { useEffect, useRef, useState } from "react";

import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogPopup,
  DialogTitle,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { toastManager } from "~/components/ui/toast";
import { Toggle, ToggleGroup } from "~/components/ui/toggle-group";
import { useLocalStorage } from "~/hooks/useLocalStorage";
import { ChevronLeftIcon, ChevronRightIcon } from "~/classicIcons";
import {
  marketPicture,
  type MarketPlugin,
  readMarket,
  tellPlugins,
  usePlugins,
} from "../pluginApi";
import { SentPlugins } from "../publish/SentPlugins";
import {
  abilitiesOf,
  addFromMarket,
  type MarketLook,
  numbersOf,
  PAGE,
  pageOf,
  searchMarket,
  shortAbilitiesOf,
  stateOf,
} from "./market";

const LOOK_KEY = "freefall:browse-look";
const Look = Schema.Literals(["pictures", "table"]);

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
  const [look, setLook] = useLocalStorage<MarketLook, MarketLook>(LOOK_KEY, "pictures", Look);
  const [wanted, setWanted] = useState(1);
  const top = useRef<HTMLDivElement>(null);
  const [opened, setOpened] = useState<MarketPlugin | null>(null);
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
  const matches = searchMarket(found.plugins, words);
  const { page, pages, shown } = pageOf(matches, wanted, PAGE[look]);
  const goTo = (next: number) => {
    setWanted(next);
    top.current?.scrollIntoView({ block: "start" });
  };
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
          <div ref={top} className="flex scroll-mt-20 items-center gap-2">
            <Input
              type="search"
              aria-label="Search plugins"
              placeholder="Search plugins"
              className="flex-1"
              value={words}
              onChange={(event) => {
                setWords(event.currentTarget.value);
                setWanted(1);
              }}
            />
            <ToggleGroup
              aria-label="How to show them"
              value={[look]}
              onValueChange={([next]) => {
                if (next !== "pictures" && next !== "table") return;
                setLook(next);
                // Stay at the plugins somebody was looking at.
                setWanted(Math.floor(((page - 1) * PAGE[look]) / PAGE[next]) + 1);
              }}
            >
              <Toggle value="pictures">Pictures</Toggle>
              <Toggle value="table">Table</Toggle>
            </ToggleGroup>
          </div>
          {shown.length === 0 ? (
            <Quiet>No plugin like that yet.</Quiet>
          ) : look === "table" ? (
            <MarketTable plugins={shown} onOpen={setOpened} />
          ) : (
            <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(min(100%,17rem),1fr))] gap-4 p-0">
              {shown.map((plugin) => (
                <MarketCard key={plugin.id} plugin={plugin} onOpen={setOpened} />
              ))}
            </ul>
          )}
          {pages > 1 ? <Pager page={page} pages={pages} onPage={goTo} /> : null}
          <p className="text-xs text-muted-foreground">
            A person looks at every plugin before it is here. A plugin still has all rights of
            Freefall on your computer, so only add what you trust.
          </p>
          <Dialog open={opened !== null} onOpenChange={(open) => open || setOpened(null)}>
            <DialogPopup
              // The whole window: a picture is what somebody comes here for.
              className="fixed inset-0 max-h-none max-w-none overflow-y-auto"
              style={{ borderRadius: 0, borderWidth: 0 }}
              bottomStickOnMobile={false}
              showCloseButton={false}
            >
              {opened === null ? null : <MarketPage plugin={opened} />}
            </DialogPopup>
          </Dialog>
        </>
      )}
    </div>
  );
}

const Quiet = ({ children }: { readonly children: string }) => (
  <p className="py-8 text-center text-sm text-muted-foreground">{children}</p>
);

function Pager({
  page,
  pages,
  onPage,
}: {
  readonly page: number;
  readonly pages: number;
  readonly onPage: (page: number) => void;
}) {
  return (
    <nav aria-label="Pages" className="flex items-center justify-center gap-1">
      <Button
        size="icon-sm"
        variant="ghost"
        aria-label="Previous page"
        disabled={page === 1}
        onClick={() => onPage(page - 1)}
      >
        <ChevronLeftIcon />
      </Button>
      {numbersOf(page, pages).map((number, at) =>
        number === null ? (
          <span
            // oxlint-disable-next-line react/no-array-index-key -- a gap has nothing else: it is before or after
            key={`gap-${at}`}
            aria-hidden
            className="w-5 text-center text-xs text-muted-foreground"
          >
            …
          </span>
        ) : (
          <Button
            key={number}
            size="icon-sm"
            variant={number === page ? "secondary" : "ghost"}
            aria-label={`Page ${number}`}
            aria-current={number === page ? "page" : undefined}
            onClick={() => onPage(number)}
          >
            <span className="text-xs tabular-nums">{number}</span>
          </Button>
        ),
      )}
      <Button
        size="icon-sm"
        variant="ghost"
        aria-label="Next page"
        disabled={page === pages}
        onClick={() => onPage(page + 1)}
      >
        <ChevronRightIcon />
      </Button>
    </nav>
  );
}

interface OpensPlugin {
  readonly plugin: MarketPlugin;
  readonly onOpen: (plugin: MarketPlugin) => void;
}

/** The name opens the plugin's page, and so does everything around it that is not a button itself. */
const OpenName = ({ plugin, onOpen }: OpensPlugin) => (
  <button
    type="button"
    aria-haspopup="dialog"
    className="max-w-full cursor-pointer truncate text-sm font-medium outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
    onClick={() => onOpen(plugin)}
  >
    {plugin.name}
  </button>
);

const dayOf = (updated: string) => {
  const day = new Date(`${updated}T12:00:00`);
  return Number.isNaN(day.getTime())
    ? ""
    : `, changed ${day.toLocaleDateString("en", { day: "numeric", month: "long", year: "numeric" })}`;
};

/** One plugin over the whole window. */
function MarketPage({ plugin }: { readonly plugin: MarketPlugin }) {
  const [noPicture, setNoPicture] = useState(plugin.picture === null);
  const abilities = abilitiesOf(plugin);
  return (
    <div
      className="mx-auto flex w-full flex-col gap-5 px-5 text-sm"
      // Below the buttons of the Mac window, and the clock of a phone.
      style={{
        // As wide as the picture, which is as big as fits with the name still below it.
        maxWidth: "min(66rem, calc(62dvh * 16 / 9 + 2.5rem))",
        paddingTop: "max(3rem, calc(env(safe-area-inset-top) + 0.75rem))",
        paddingBottom: "max(2.5rem, env(safe-area-inset-bottom))",
      }}
    >
      <DialogClose render={<Button size="sm" variant="ghost" className="w-fit" />}>
        <ChevronLeftIcon />
        Back
      </DialogClose>
      {noPicture ? null : (
        <img
          src={marketPicture(plugin)}
          alt={`Picture of ${plugin.name}`}
          className="aspect-[16/9] w-full rounded-xl border bg-muted object-contain"
          onError={() => setNoPicture(true)}
        />
      )}
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div>
          <DialogTitle>{plugin.name}</DialogTitle>
          <p className="m-0 text-muted-foreground">
            {`by ${plugin.maker}, version ${plugin.version}${dayOf(plugin.updated)}`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <MarketButtons plugin={plugin} />
        </div>
      </div>
      <DialogDescription>{plugin.description}</DialogDescription>
      {abilities.length === 0 ? null : (
        <div className="flex flex-col gap-1.5 text-muted-foreground">
          <p className="m-0 font-medium text-foreground">Good to know</p>
          <Abilities of={abilities} />
        </div>
      )}
    </div>
  );
}

const Abilities = ({ of }: { readonly of: readonly string[] }) => (
  <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
    {of.map((ability) => (
      <li key={ability} className="flex items-baseline gap-1.5 wrap-anywhere">
        <span
          aria-hidden
          className="size-1 shrink-0 -translate-y-[0.2em] rounded-full bg-warning"
        />
        {ability}
      </li>
    ))}
  </ul>
);

/** The same plugins without their pictures, to see many at once. */
function MarketTable({
  plugins,
  onOpen,
}: {
  readonly plugins: readonly MarketPlugin[];
  readonly onOpen: (plugin: MarketPlugin) => void;
}) {
  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <table className="w-full table-fixed text-start text-xs">
        <thead>
          <tr className="border-b">
            <th scope="col" className="py-2.5 ps-3.5 pe-2 text-start font-medium">
              Plugin
            </th>
            <th scope="col" className="px-2 py-2.5 text-start font-medium w-32 max-sm:hidden">
              Made by
            </th>
            <th scope="col" className="px-2 py-2.5 text-start font-medium w-18 max-sm:hidden">
              Version
            </th>
            <th scope="col" className="w-24 py-2.5 ps-2 pe-3.5">
              <span className="sr-only">Add it</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {plugins.map((plugin) => (
            <MarketLine key={plugin.id} plugin={plugin} onOpen={onOpen} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function MarketLine({ plugin, onOpen }: OpensPlugin) {
  const can = shortAbilitiesOf(plugin);
  return (
    <tr className="relative border-b last:border-b-0 hover:bg-accent/40">
      <td className="py-2 ps-3.5 pe-2">
        <div className="flex flex-wrap items-baseline gap-x-2.5">
          <OpenName plugin={plugin} onOpen={onOpen} />
          {can.length === 0 ? null : (
            <p className="m-0 flex shrink-0 items-center gap-1.5 text-muted-foreground">
              <span aria-hidden className="size-1 shrink-0 rounded-full bg-warning" />
              {can.join(" · ")}
            </p>
          )}
        </div>
        <p className="m-0 truncate text-muted-foreground">
          <span className="sm:hidden">{`${plugin.maker}: `}</span>
          {plugin.description}
        </p>
      </td>
      <td className="px-2 py-2 truncate text-muted-foreground max-sm:hidden">{plugin.maker}</td>
      <td className="px-2 py-2 text-muted-foreground tabular-nums max-sm:hidden">
        {plugin.version}
      </td>
      <td className="py-2 ps-2 pe-3.5">
        <div className="relative z-1 ms-auto flex w-fit flex-col items-end gap-1">
          <MarketButtons plugin={plugin} small />
        </div>
      </td>
    </tr>
  );
}

/** Add, update, on and off. `small`: with short words, in the table. */
function MarketButtons({
  plugin,
  small = false,
}: {
  readonly plugin: MarketPlugin;
  readonly small?: boolean;
}) {
  const { overview } = usePlugins();
  const [busy, setBusy] = useState(false);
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
    <>
      {state === "add" || state === "update" ? (
        <Button size="xs" disabled={busy} onClick={() => void add()}>
          {busy
            ? "Adding…"
            : state === "add"
              ? "Add"
              : small
                ? "Update"
                : `Update to ${plugin.version}`}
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
        <span className="text-xs text-muted-foreground">
          {small ? "Your own" : "You have your own with this name"}
        </span>
      ) : null}
    </>
  );
}

function MarketCard({ plugin, onOpen }: OpensPlugin) {
  const [noPicture, setNoPicture] = useState(plugin.picture === null);
  return (
    <li className="relative flex flex-col overflow-hidden rounded-xl border bg-card hover:border-ring/50">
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
          <h3 className="m-0 text-sm font-medium">
            <OpenName plugin={plugin} onOpen={onOpen} />
          </h3>
          <p className="m-0 text-xs text-muted-foreground">
            {`by ${plugin.maker}, version ${plugin.version}`}
          </p>
        </div>
        <p className="m-0 text-muted-foreground">{plugin.description}</p>
        <div className="text-xs text-muted-foreground">
          <Abilities of={abilitiesOf(plugin)} />
        </div>
        <div className="relative z-1 mt-auto flex w-fit items-center gap-2 pt-1.5">
          <MarketButtons plugin={plugin} />
        </div>
      </div>
    </li>
  );
}
