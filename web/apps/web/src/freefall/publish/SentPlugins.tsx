/* oxlint-disable t3code/no-untranslated-copy -- Freefall is ours alone and stays English */
import { useEffect, useState } from "react";
import { useStore } from "zustand";

import { Button } from "~/components/ui/button";
import { ensureLocalApi } from "~/localApi";
import { usePlugins } from "../pluginApi";
import { DropArea, publishFailed, usePublishDrop } from "./PublishDialog";
import { forgetSent, openPublish, publishStore, readSent, type Sent } from "./publish";

const STATE: Readonly<Record<Sent["state"], string>> = {
  waiting: "Somebody is going to look at it",
  fix: "Something has to be fixed first",
  in: "It is in. Others see it in a few minutes",
  closed: "It was not taken over",
  unknown: "On its way",
};

/** On top of Browse: the way in for a plugin of your own, and how far the ones are that you sent. */
export function SentPlugins() {
  const { busy, drop } = usePublishDrop();
  const round = useStore(publishStore, (state) => state.round);
  return (
    <>
      <DropArea
        label="Your own plugin"
        onDrop={drop}
        className="flex flex-wrap items-center gap-3 px-4 py-3.5 text-sm"
      >
        <div className="min-w-0 flex-1">
          <p className="font-medium">Made one yourself?</p>
          <p className="text-muted-foreground">
            Share it with everybody: drag it here, or choose it.
          </p>
        </div>
        <Button size="sm" disabled={busy} onClick={() => openPublish()}>
          {busy ? "Reading it…" : "Put yours in"}
        </Button>
      </DropArea>
      <SentList key={round} />
    </>
  );
}

function SentList() {
  const [sent, setSent] = useState<readonly Sent[]>([]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- asks when somebody opens Browse
  useEffect(() => {
    let gone = false;
    readSent().then(
      (answer) => gone || setSent(answer),
      () => undefined,
    );
    return () => {
      gone = true;
    };
  }, []);
  if (sent.length === 0) return null;
  const forget = (id: string) =>
    void forgetSent(id).then(
      () => setSent((list) => list.filter((entry) => entry.id !== id)),
      publishFailed,
    );
  return (
    <ul className="m-0 flex list-none flex-col gap-2 p-0">
      {sent.map((entry) => (
        <Row key={entry.id} entry={entry} onForget={() => forget(entry.id)} />
      ))}
    </ul>
  );
}

function Row({ entry, onForget }: { readonly entry: Sent; readonly onForget: () => void }) {
  const { overview } = usePlugins();
  const mine = overview.plugins.find(({ id }) => id === entry.id);
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg border px-3.5 py-2.5 text-sm">
      <div className="min-w-0 flex-1">
        <p className="font-medium">{`${entry.name} ${entry.version}`}</p>
        <p className="text-xs text-muted-foreground">
          {`${STATE[entry.state]}${entry.answered ? ". Somebody wrote you something" : ""}.`}
        </p>
        {entry.said.map((line) => (
          <p key={line} className="text-xs text-warning wrap-anywhere">
            {line}
          </p>
        ))}
      </div>
      {entry.state === "fix" && mine ? (
        <Button size="xs" onClick={() => openPublish(mine.folder)}>
          Send again
        </Button>
      ) : null}
      <Button
        size="xs"
        variant="outline"
        onClick={() => void ensureLocalApi().shell.openExternal(entry.address).catch(publishFailed)}
      >
        {entry.answered ? "Read it" : "See it"}
      </Button>
      {entry.state === "closed" ? (
        <Button size="xs" variant="ghost" onClick={onForget}>
          Take off
        </Button>
      ) : null}
    </li>
  );
}
