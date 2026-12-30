/* oxlint-disable t3code/no-untranslated-copy -- Freefall is ours alone and stays English */
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { Switch } from "~/components/ui/switch";
import { toastManager } from "~/components/ui/toast";
import { openChat } from "../openChat";
import { canPublish, openPublish } from "../publish/publish";
import { guideOf } from "./makePlugin";
import { type Plugin, tellPlugins, usePlugins } from "../pluginApi";
import { openPluginPage, openPluginPanel, useRegistry, type ViewProps } from "../runtime";

const failed = (error: unknown) =>
  toastManager.add({
    type: "error",
    title: "That did not work",
    description: error instanceof Error ? error.message : String(error),
  });
const write = (text: string) => {
  const done = openChat()?.composer.current?.insertTextAtEnd(text, { ensureLeadingBoundary: true });
  if (!done) failed("The message box is busy. Try again in a moment.");
};

/** ```freefall-plugin with an id in it: the plugin an agent made, ready to be switched on. */
export function PluginCard({ text = "" }: ViewProps) {
  const id = text.trim().split(/\s/, 1)[0] ?? "";
  const { overview, reachable } = usePlugins();
  const plugin = overview.plugins.find((entry) => entry.id === id);
  return (
    <div className="my-3 flex max-w-md flex-col gap-2.5 rounded-xl border bg-card p-3.5 text-sm text-card-foreground">
      {plugin ? (
        <Known plugin={plugin} on={overview.on[id] === true} />
      ) : (
        <div className="text-muted-foreground">
          {reachable === true
            ? `The plugin "${id}" is not in your plugins folder (any more).`
            : "Looking for the plugin…"}
        </div>
      )}
    </div>
  );
}

function Known({ plugin, on }: { readonly plugin: Plugin; readonly on: boolean }) {
  const [busy, setBusy] = useState(false);
  const { overview } = usePlugins();
  const crashed = useRegistry((state) => state.errors[plugin.id]);
  const panels = useRegistry((state) => state.panels);
  const pages = useRegistry((state) => state.pages);
  const problem = plugin.error ?? (on ? crashed : undefined);
  const own = (view: { readonly plugin: string }) => view.plugin === plugin.id;
  const change = (next: boolean) => {
    setBusy(true);
    tellPlugins("switch", { id: plugin.id, on: next })
      .catch(failed)
      .finally(() => setBusy(false));
  };
  return (
    <>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="font-medium">{plugin.name}</div>
          <div className="text-muted-foreground">{plugin.description}</div>
        </div>
        <Switch
          checked={on}
          disabled={busy || plugin.error !== null}
          aria-label={on ? `${plugin.name} is on` : `Switch ${plugin.name} on`}
          onCheckedChange={change}
        />
      </div>
      {problem ? <div className="break-words text-destructive">{problem}</div> : null}
      {plugin.notes?.map((note) => (
        <div key={note} className="text-xs text-muted-foreground">
          {note}
        </div>
      ))}
      <div className="flex flex-wrap gap-1.5">
        {on
          ? [
              ...panels.filter(own).map((view) => (
                <Button key={view.key} size="xs" onClick={() => openPluginPanel(view)}>
                  Open {view.title}
                </Button>
              )),
              ...pages.filter(own).map((view) => (
                <Button key={view.key} size="xs" onClick={() => openPluginPage(view)}>
                  Open {view.title}
                </Button>
              )),
            ]
          : null}
        {problem ? (
          <Button
            size="xs"
            variant="outline"
            onClick={() => write(`The plugin "${plugin.name}" says: ${problem}\nPlease fix it.`)}
          >
            Ask the agent to fix it
          </Button>
        ) : (
          <>
            <Button
              size="xs"
              variant="outline"
              onClick={() =>
                write(
                  `Change my Freefall plugin "${plugin.name}". Read "Changing one" in ${guideOf(overview.folder)} first. What should be different: `,
                )
              }
            >
              Change something
            </Button>
            {canPublish(plugin) ? (
              <Button size="xs" variant="outline" onClick={() => openPublish(plugin.folder)}>
                Put it in the marketplace
              </Button>
            ) : null}
          </>
        )}
      </div>
    </>
  );
}
