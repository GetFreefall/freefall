/* oxlint-disable t3code/no-untranslated-copy -- the import is ours alone and stays English */
import { useEffect, useState } from "react";

import { SettingsPageContainer, SettingsSection } from "~/components/settings/settingsLayout";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { T3_NAME } from "./mode";
import { askJson, tellPlugins } from "./pluginApi";

interface ImportChat {
  readonly id: string;
  readonly title: string;
  readonly project: string;
  readonly projectId: string | null;
  readonly archived: boolean;
  /** When something was last said. */
  readonly last: string;
  readonly asked: number;
  readonly helpers: number;
  readonly running: boolean;
  /** "newer": it went on over there. "both": it went on in both apps. */
  readonly state: "new" | "newer" | "both" | "same";
}
interface ImportList {
  readonly found: boolean;
  readonly chats: readonly ImportChat[];
  readonly newerApp?: boolean;
  /** How many chats here have an agent at work, which a restart stops. */
  readonly workingHere?: number;
  readonly last: {
    readonly ok: boolean;
    readonly at: string;
    readonly chats?: number;
    readonly error?: string;
  } | null;
}

const STATES = {
  new: "New",
  newer: `Went on in ${T3_NAME}`,
  both: "Went on in both",
  same: "Up to date",
} as const;

const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
const moment = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});
const chatsText = (count: number) => (count === 1 ? "1 chat" : `${count} chats`);

/** Settings > Import chats: brings chats over from T3 Code, all of them or a few. */
export function ImportSettings() {
  const [list, setList] = useState<ImportList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [phase, setPhase] = useState<"choosing" | "sure" | "leaving">("choosing");
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads what another app has on disk
  useEffect(() => {
    let gone = false;
    askJson<ImportList>("import").then(
      (answer) => {
        if (gone) return;
        setList(answer);
        setChosen(
          new Set(
            answer.chats
              .filter(({ state }) => state === "new" || state === "newer")
              .map(({ id }) => id),
          ),
        );
      },
      (problem: unknown) => {
        if (!gone) setError(problem instanceof Error ? problem.message : String(problem));
      },
    );
    return () => {
      gone = true;
    };
  }, []);

  const start = () => {
    setPhase("leaving");
    tellPlugins("import", { roots: [...chosen] }).catch((problem: unknown) => {
      setPhase("choosing");
      setError(problem instanceof Error ? problem.message : String(problem));
    });
  };

  const chats = list?.chats ?? [];
  const projects = [...new Map(chats.map((chat) => [chat.projectId, chat.project]))];
  const replaced = chats.filter((chat) => chosen.has(chat.id) && chat.state === "both").length;
  const openable = chats.filter((chat) => chat.state !== "same");
  return (
    <SettingsPageContainer>
      <SettingsSection
        title={`From ${T3_NAME}`}
        description={`Whole chats with every message, picture and helper agent, so you can go on where you were. ${T3_NAME} is only read: nothing changes there, and it can stay open.`}
      >
        <div className="flex flex-col gap-3 px-3 py-3 text-sm sm:px-4">
          {error === null ? null : (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
          {list?.last ? (
            <p className={list.last.ok ? "text-muted-foreground" : "text-destructive"}>
              {list.last.ok
                ? `Last import: ${chatsText(list.last.chats ?? 0)}, ${moment.format(new Date(list.last.at))}.`
                : `The last import did not work, and nothing was changed: ${list.last.error}`}
            </p>
          ) : null}
          {list === null ? (
            error === null ? (
              <p className="text-muted-foreground">Looking for chats</p>
            ) : null
          ) : !list.found ? (
            <p className="text-muted-foreground">{T3_NAME} has no chats on this computer.</p>
          ) : (
            <>
              {list.newerApp ? (
                <p className="text-warning">
                  {T3_NAME} is a newer version than the one Freefall was made from. This usually
                  works. Freefall keeps a copy of your chats from before.
                </p>
              ) : null}
              <div className="flex flex-wrap items-center gap-2">
                {phase === "sure" ? (
                  <>
                    <Button size="sm" onClick={start}>
                      Yes, bring them over
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setPhase("choosing")}>
                      Not now
                    </Button>
                  </>
                ) : (
                  <Button
                    size="sm"
                    disabled={chosen.size === 0 || phase === "leaving"}
                    onClick={() => setPhase("sure")}
                  >
                    {phase === "leaving"
                      ? "Freefall opens again in a moment"
                      : chosen.size === 0
                        ? "Choose chats"
                        : `Bring over ${chatsText(chosen.size)}`}
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={phase === "leaving"}
                  onClick={() =>
                    setChosen(
                      chosen.size === openable.length
                        ? new Set()
                        : new Set(openable.map(({ id }) => id)),
                    )
                  }
                >
                  {chosen.size === openable.length && openable.length > 0 ? "None" : "All"}
                </Button>
              </div>
              {phase === "sure" ? (
                <p className="text-muted-foreground">
                  Freefall closes and opens again, that takes a few seconds.
                  {list.workingHere
                    ? ` An agent is at work in ${chatsText(list.workingHere)} here and will be cut off.`
                    : ""}
                  {replaced > 0
                    ? ` ${chatsText(replaced)} went on in both apps: what was said here since the last import is replaced.`
                    : ""}
                </p>
              ) : null}
            </>
          )}
        </div>
      </SettingsSection>
      {projects.map(([id, name]) => (
        <SettingsSection key={id ?? name} title={name}>
          {chats
            .filter((chat) => chat.projectId === id)
            .map((chat) => (
              <label
                key={chat.id}
                className="flex min-h-10 cursor-pointer items-center gap-3 px-3 py-1.5 text-sm hover:bg-accent/40 sm:px-4"
              >
                <Checkbox
                  checked={chosen.has(chat.id)}
                  disabled={phase === "leaving"}
                  onCheckedChange={(checked) => {
                    const next = new Set(chosen);
                    if (checked) next.add(chat.id);
                    else next.delete(chat.id);
                    setChosen(next);
                  }}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{chat.title}</span>
                  <span className="block truncate text-xs text-muted-foreground tabular-nums">
                    {[
                      day.format(new Date(chat.last)),
                      `${chat.asked} of your messages`,
                      chat.helpers > 0 ? `${chat.helpers} helper chats` : null,
                      chat.archived ? "archived" : null,
                      chat.running ? "an agent is still at work there" : null,
                    ]
                      .filter(Boolean)
                      .join(", ")}
                  </span>
                </span>
                <span
                  className={`shrink-0 text-xs ${
                    chat.state === "both"
                      ? "text-warning"
                      : chat.state === "same"
                        ? "text-muted-foreground/70"
                        : "text-foreground"
                  }`}
                >
                  {STATES[chat.state]}
                </span>
              </label>
            ))}
        </SettingsSection>
      ))}
    </SettingsPageContainer>
  );
}
