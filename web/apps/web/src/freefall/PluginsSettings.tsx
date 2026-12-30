/* oxlint-disable t3code/no-untranslated-copy -- the plugins are ours alone and stay English */
import { type ReactNode, useEffect, useRef, useState } from "react";

import { FolderOpenIcon, PlusIcon } from "~/classicIcons";
import { useNavigateToMainApp } from "~/components/sidebar/mainAppLocation";
import {
  SettingsPageContainer,
  SettingsRow,
  SettingsSection,
} from "~/components/settings/settingsLayout";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "~/components/ui/menu";
import { Switch } from "~/components/ui/switch";
import { toastManager } from "~/components/ui/toast";
import { Toggle, ToggleGroup } from "~/components/ui/toggle-group";
import { useFileContextMenu } from "~/fileContextMenu";
import { usePrimaryEnvironmentId } from "~/state/environments";
import { shellEnvironment } from "~/state/shell";
import { useAtomCommand } from "~/state/use-atom-command";
import { AlertsSettings } from "./alerts/AlertsSettings";
import { BUILT_IN, builtInOn } from "./builtIn";
import { guideOf, openPluginMaker } from "./maker/makePlugin";
import { Browse } from "./market/Browse";
import { addFromMarket } from "./market/market";
import { openChat } from "./openChat";
import {
  askJson,
  installPlugin,
  lookAtShare,
  packPlugin,
  type Plugin,
  type PluginOverview,
  type PluginService,
  type PluginSetting,
  type PluginShare,
  pluginStore,
  saveValues,
  settingsOf,
  type SettingValue,
  tellPlugins,
  usePlugins,
} from "./pluginApi";
import { useRegistry } from "./runtime";

const failed = (error: unknown) =>
  toastManager.add({
    type: "error",
    title: "That did not work",
    description: error instanceof Error ? error.message : String(error),
  });
const tell = (action: string, body: object) => tellPlugins(action, body).catch(failed);

/** Settings > Plugins: the built-in parts, the owner's own plugins, and a way to make more. */
export function PluginsSettings() {
  const { overview, reachable } = usePlugins();
  const askAgent = useAskAgent();
  const openFolder = useOpenFolder();
  const load = useLoad();
  const [choosing, setChoosing] = useState(false);
  const [place, setPlace] = useState<"mine" | "browse">("mine");
  const guide = guideOf(overview.folder);
  const choice = (
    <ToggleGroup
      aria-label="Which plugins"
      value={[place]}
      onValueChange={(next) => {
        if (next[0] === "mine" || next[0] === "browse") setPlace(next[0]);
      }}
    >
      <Toggle value="mine">Yours</Toggle>
      <Toggle value="browse">Browse</Toggle>
    </ToggleGroup>
  );
  if (place === "browse") {
    return (
      <SettingsPageContainer>
        {choice}
        <Browse />
      </SettingsPageContainer>
    );
  }
  return (
    <SettingsPageContainer>
      {choice}
      {reachable === false ? (
        <p role="alert" className="rounded-lg border px-3 py-2 text-sm text-muted-foreground">
          The plugin part of Freefall does not answer. It starts again by itself; if this stays,
          close Freefall and open it again.
        </p>
      ) : null}
      <SettingsSection
        title="Your plugins"
        headerAction={
          <div className="flex items-center gap-1.5">
            {openFolder ? (
              <Button
                size="xs"
                variant="outline"
                disabled={!reachable}
                onClick={() => openFolder(overview.folder)}
              >
                <FolderOpenIcon />
                Open folder
              </Button>
            ) : null}
            <AddPlugin
              disabled={!reachable}
              onUseFolder={() => setChoosing(true)}
              onMake={openPluginMaker}
            />
          </div>
        }
      >
        {choosing ? <LinkFolder onClose={() => setChoosing(false)} /> : null}
        {overview.plugins.length === 0 ? (
          <p className="px-3 py-3 text-sm text-muted-foreground sm:px-4">
            None yet. A plugin can add a tab, a page, a widget in the chat, or a new look. Find one
            under Browse, or make your own.
          </p>
        ) : (
          overview.plugins.map((plugin) => (
            <PluginRow
              key={plugin.folder}
              plugin={plugin}
              overview={overview}
              load={load}
              onOpen={openFolder}
              onAsk={(wish = "What should be different: ") =>
                askAgent(
                  `Change my Freefall plugin "${plugin.name}" in ${plugin.folder}. Read ${guide} first. ${wish}`,
                )
              }
            />
          ))
        )}
      </SettingsSection>
      <SettingsSection title="Built in">
        {BUILT_IN.map((part) => {
          const on = builtInOn(part.id, overview);
          return (
            <SettingsRow
              key={part.id}
              foldable={on && (part.settings.length > 0 || part.id === "alerts")}
              title={part.name}
              description={part.description}
              control={
                part.always ? null : (
                  <Switch
                    checked={on}
                    disabled={!reachable}
                    aria-label={part.name}
                    onCheckedChange={(next) => void tell("switch", { id: part.id, on: next })}
                  />
                )
              }
            >
              {on ? <Fields id={part.id} settings={part.settings} overview={overview} /> : null}
              {on && part.id === "alerts" ? <AlertsSettings /> : null}
            </SettingsRow>
          );
        })}
      </SettingsSection>
    </SettingsPageContainer>
  );
}

interface Load {
  readonly megabytes: number;
  readonly cpu: number;
}
type Loads = Readonly<Record<string, Load>>;
const LOAD_EVERY_MS = 5_000;
/** What the background programs use, by "plugin/program". Only asked for while this page is open. */
function useLoad(): Loads {
  const [load, setLoad] = useState<Loads>({});
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- asks the plugin program again and again while the page is open
  useEffect(() => {
    const ask = () => {
      if (document.visibilityState === "visible") {
        askJson<Loads>("load").then(setLoad, () => setLoad({}));
      }
    };
    ask();
    const timer = setInterval(ask, LOAD_EVERY_MS);
    return () => clearInterval(timer);
  }, []);
  return load;
}

/** The three ways to get one: an agent makes it, somebody sent a file, or it is in a project. */
function AddPlugin({
  disabled,
  onMake,
  onUseFolder,
}: {
  readonly disabled: boolean;
  readonly onMake: () => void;
  readonly onUseFolder: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const add = async (file: File) => {
    setBusy(true);
    try {
      const id = await installPlugin(file);
      const { plugins, on } = pluginStore.getState().overview;
      const plugin = plugins.find((entry) => entry.id === id);
      toastManager.add({
        type: "success",
        title: `${plugin?.name ?? id} ${plugin?.version ?? ""} is in Freefall`,
        description: on[id] ? "It is on." : "Switch it on in the list.",
      });
    } catch (error) {
      failed(error);
    }
    setBusy(false);
  };
  return (
    <>
      <input
        ref={input}
        type="file"
        accept=".zip,application/zip"
        aria-label="Plugin file"
        className="hidden"
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) void add(file);
        }}
      />
      <Menu>
        <MenuTrigger render={<Button size="xs" variant="outline" disabled={disabled || busy} />}>
          <PlusIcon />
          {busy ? "Adding…" : "Add plugin"}
        </MenuTrigger>
        <MenuPopup align="end">
          <MenuItem onClick={onMake}>Make one with an agent</MenuItem>
          {/* A newer version takes the place of the older one. */}
          <MenuItem onClick={() => input.current?.click()}>From a file (.zip)…</MenuItem>
          <MenuItem onClick={onUseFolder}>From a folder…</MenuItem>
        </MenuPopup>
      </Menu>
    </>
  );
}

/** Goes back to the chat and leaves the beginning of a message there. */
function useAskAgent() {
  const back = useNavigateToMainApp();
  return (text: string) => {
    void back();
    const until = Date.now() + 5_000;
    const write = () => {
      const composer = openChat()?.composer.current;
      if (composer?.insertTextAtEnd(text, { ensureLeadingBoundary: true })) return;
      if (Date.now() < until) setTimeout(write, 150);
      else failed("Open a chat first, then try again.");
    };
    // The page it came from still has to appear.
    setTimeout(write, 250);
  };
}

/** Shows a folder in Finder, File Explorer or Files. Nothing on a phone, where it would open on the computer. */
function useOpenFolder(): ((folder: string) => void) | undefined {
  const environmentId = usePrimaryEnvironmentId();
  const { capabilities } = useFileContextMenu(environmentId);
  const open = useAtomCommand(shellEnvironment.openInEditor, { reportFailure: false });
  if (environmentId === null || !capabilities.canOpenDefault) return undefined;
  return (folder) => {
    // The empty position says that a ":12" at the end belongs to the name.
    const input = { cwd: folder, editor: "file-manager", position: {} } as const;
    void open({ environmentId, input }).then((result) => {
      if (result._tag === "Failure") failed(`Could not open ${folder}`);
    });
  };
}

function PluginRow({
  plugin,
  overview,
  load,
  onOpen,
  onAsk,
}: {
  readonly plugin: Plugin;
  readonly overview: PluginOverview;
  readonly load: Loads;
  readonly onOpen: ((folder: string) => void) | undefined;
  readonly onAsk: (wish?: string) => void;
}) {
  const problem = useRegistry((state) => state.errors[plugin.id]) ?? null;
  const [removing, setRemoving] = useState(false);
  const on = overview.on[plugin.id] === true;
  const error = plugin.error ?? (on ? problem : null);
  const took = useRegistry((state) => state.loaded[plugin.id]);
  const toggle = (
    <Switch
      checked={on && plugin.error === null}
      disabled={plugin.error !== null}
      aria-label={plugin.name}
      onCheckedChange={(next) => void tell("switch", { id: plugin.id, on: next })}
    />
  );
  return (
    <SettingsRow
      foldable
      status={error === null ? null : <span className="break-words text-destructive">{error}</span>}
      title={
        <span className="inline-flex items-center gap-1.5">
          {plugin.name}
          {plugin.beta ? (
            <Badge size="sm" variant="secondary">
              Beta
            </Badge>
          ) : null}
        </span>
      }
      description={plugin.description}
      control={
        plugin.newer ? (
          <div className="flex items-center gap-2.5">
            <UpdatePlugin id={plugin.id} version={plugin.newer} />
            {toggle}
          </div>
        ) : (
          toggle
        )
      }
    >
      <div className="flex flex-col gap-3 pt-3">
        {on ? <Fields id={plugin.id} settings={plugin.settings} overview={overview} /> : null}
        {plugin.services.map((service) => (
          <Service
            key={service.name}
            plugin={plugin.id}
            service={service}
            load={load[`${plugin.id}/${service.name}`]}
          />
        ))}
        {on && took !== undefined && took > SLOW_MS ? (
          <p className="text-xs text-warning">
            {`Slow: its code took ${(took / 1000).toFixed(1)} seconds to load.`}
          </p>
        ) : null}
        {plugin.notes?.length ? (
          <div className="text-xs text-muted-foreground">
            <p className="font-medium">Does not work on every system yet</p>
            {plugin.notes.map((note) => (
              <p key={note}>{note}</p>
            ))}
          </div>
        ) : null}
        <div className="flex flex-wrap items-center gap-2">
          <Button size="xs" variant="outline" onClick={() => onAsk()}>
            Ask an agent to change it
          </Button>
          {plugin.error === null ? <SharePlugin plugin={plugin} onAsk={onAsk} /> : null}
          {onOpen ? (
            <Button size="xs" variant="outline" onClick={() => onOpen(plugin.folder)}>
              Open folder
            </Button>
          ) : null}
          {removing ? (
            <>
              <Button
                size="xs"
                variant="destructive"
                onClick={() => {
                  setRemoving(false);
                  void tell("remove", { folder: plugin.folder });
                }}
              >
                {plugin.linked ? "Take off this list" : "Yes, remove it"}
              </Button>
              <Button size="xs" variant="ghost" onClick={() => setRemoving(false)}>
                Keep it
              </Button>
            </>
          ) : (
            <Button size="xs" variant="ghost" onClick={() => setRemoving(true)}>
              Remove
            </Button>
          )}
          <span className="min-w-0 flex-1 truncate text-right text-xs text-muted-foreground">
            {[plugin.version && `Version ${plugin.version}`, plugin.folder]
              .filter(Boolean)
              .join(", ")}
          </span>
        </div>
      </div>
    </SettingsRow>
  );
}

/** Only for a plugin from the marketplace. The old version stays in the folder of removed plugins. */
function UpdatePlugin({ id, version }: { readonly id: string; readonly version: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      size="xs"
      variant="outline"
      disabled={busy}
      onClick={() => {
        setBusy(true);
        void addFromMarket(id)
          .catch(failed)
          .finally(() => setBusy(false));
      }}
    >
      {busy ? "Updating…" : `Update to ${version}`}
    </Button>
  );
}

/** Makes a file for somebody else. Says first what they or the owner would not like. */
function SharePlugin({
  plugin,
  onAsk,
}: {
  readonly plugin: Plugin;
  readonly onAsk: (wish: string) => void;
}) {
  const [share, setShare] = useState<PluginShare | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async ({ file, leftOut }: PluginShare) => {
    saveBlob(await packPlugin(plugin.folder), file);
    setShare(null);
    toastManager.add({
      type: "success",
      title: `Saved ${file}`,
      description: `Send it to somebody. They add it with Settings > Plugins > Add plugin > From a file.${
        leftOut.length > 0 ? ` Left out: ${leftOut.join(", ")}.` : ""
      }`,
    });
  };
  const run = (work: () => Promise<void>) => {
    setBusy(true);
    work()
      .catch(failed)
      .finally(() => setBusy(false));
  };
  const look = async () => {
    const found = await lookAtShare(plugin.folder);
    if (found.notes.length === 0 && found.problem === null) await save(found);
    else setShare(found);
  };
  return (
    <>
      <Button
        size="xs"
        variant="outline"
        disabled={busy}
        onClick={() => (share === null ? run(look) : setShare(null))}
      >
        {busy ? "Making the file…" : "Share"}
      </Button>
      {share === null ? null : (
        <div className="order-last flex w-full flex-col gap-2 rounded-lg border px-3 py-2 text-xs">
          <p className="font-medium">
            {share.problem ?? "Look at this before you give it to somebody"}
          </p>
          <ul className="m-0 flex list-disc flex-col gap-1 ps-4 text-muted-foreground">
            {share.notes.map((note) => (
              <li key={note} className="wrap-anywhere">
                {note}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            {share.notes.length > 0 ? (
              <Button
                size="xs"
                variant="outline"
                onClick={() =>
                  onAsk(
                    `I want to give it to somebody, so fix this first: ${share.notes.join("; ")}.`,
                  )
                }
              >
                Ask an agent to fix it
              </Button>
            ) : null}
            {share.problem === null ? (
              <Button
                size="xs"
                variant="outline"
                disabled={busy}
                onClick={() => run(() => save(share))}
              >
                Save it anyway
              </Button>
            ) : null}
            <Button size="xs" variant="ghost" onClick={() => setShare(null)}>
              Close
            </Button>
          </div>
        </div>
      )}
    </>
  );
}

function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** From here on it says so: the owner may want to switch it off. */
const SLOW_MS = 1_000;
const HEAVY_MB = 500;
const HEAVY_CPU = 50;

const STATUS: Readonly<Record<PluginService["status"], string>> = {
  off: "Off",
  running: "Running",
  stopped: "Starting again",
  elsewhere: "Running, started outside Freefall",
};

function Service({
  plugin,
  service,
  load,
}: {
  readonly plugin: string;
  readonly service: PluginService;
  readonly load: Load | undefined;
}) {
  const heavy = load !== undefined && (load.megabytes > HEAVY_MB || load.cpu > HEAVY_CPU);
  const ink =
    service.status === "stopped"
      ? "bg-warning"
      : service.status === "off"
        ? "bg-muted-foreground/40"
        : "bg-success";
  return (
    <div className="flex flex-col gap-1 text-xs">
      <div className="flex min-h-6 items-center gap-2">
        <span aria-hidden className={`size-1.5 shrink-0 rounded-full ${ink}`} />
        <span className="font-medium">{service.name}</span>
        <span className="min-w-0 flex-1 truncate text-muted-foreground">
          {service.status === "off" && service.whenUsed
            ? "Starts when you use it"
            : STATUS[service.status]}
          {service.port === null ? "" : `, port ${service.port}`}
        </span>
        {load === undefined ? null : (
          <span
            className={`shrink-0 tabular-nums ${heavy ? "text-warning" : "text-muted-foreground"}`}
          >
            {`${heavy ? "Heavy: " : ""}${load.megabytes} MB, ${load.cpu}% processor`}
          </span>
        )}
        {service.status === "running" || service.status === "stopped" ? (
          <Button
            size="xs"
            variant="ghost"
            onClick={() => void tell("restart", { id: plugin, name: service.name })}
          >
            Restart
          </Button>
        ) : null}
      </div>
      {service.status === "stopped" && service.problem ? (
        <pre className="m-0 max-h-32 overflow-auto rounded-md bg-muted px-2.5 py-1.5 whitespace-pre-wrap text-muted-foreground">
          {[service.problem, service.log].filter(Boolean).join("\n")}
        </pre>
      ) : null}
    </div>
  );
}

function Fields({
  id,
  settings,
  overview,
}: {
  readonly id: string;
  readonly settings: readonly PluginSetting[];
  readonly overview: PluginOverview;
}) {
  if (settings.length === 0) return null;
  const values = settingsOf(id, settings, overview);
  return (
    <div className="flex flex-col gap-2 pt-3">
      {settings.map((setting) => (
        <Field
          key={setting.key}
          setting={setting}
          value={values[setting.key]}
          onChange={(value) => void saveValues(id, { [setting.key]: value }).catch(failed)}
        />
      ))}
    </div>
  );
}

function Field({
  setting,
  value,
  onChange,
}: {
  readonly setting: PluginSetting;
  readonly value: SettingValue | undefined;
  readonly onChange: (value: SettingValue) => void;
}) {
  const label = setting.label ?? setting.key;
  const line = (control: ReactNode) => (
    <div className="flex min-h-7 flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm">
      <span>
        {label}
        {setting.hint ? (
          <span className="block text-xs text-muted-foreground">{setting.hint}</span>
        ) : null}
      </span>
      {control}
    </div>
  );
  switch (setting.type) {
    case "switch":
      return line(
        <Switch size="sm" checked={value === true} aria-label={label} onCheckedChange={onChange} />,
      );
    case "choice":
      return line(
        <ToggleGroup
          aria-label={label}
          value={[String(value)]}
          onValueChange={(next) => {
            if (next[0] !== undefined) onChange(String(next[0]));
          }}
        >
          {setting.options?.map((option) => {
            const { value: key, label: name } =
              typeof option === "string" ? { value: option, label: option } : option;
            return (
              <Toggle key={key} value={key}>
                {name}
              </Toggle>
            );
          })}
        </ToggleGroup>,
      );
    case "color":
      return line(<Late label={label} type="color" value={String(value)} onChange={onChange} />);
    case "number":
      return line(
        setting.min === undefined || setting.max === undefined ? (
          <Late
            label={label}
            type="number"
            value={String(value ?? "")}
            onChange={(next) => {
              if (next !== "" && Number.isFinite(Number(next))) onChange(Number(next));
            }}
          />
        ) : (
          <Late
            label={label}
            type="range"
            min={setting.min}
            max={setting.max}
            step={setting.step ?? 1}
            value={String(value ?? setting.min)}
            onChange={(next) => onChange(Number(next))}
          />
        ),
      );
    case "text":
      return line(
        <Late label={label} type="text" value={String(value ?? "")} onChange={onChange} />,
      );
  }
}

/** Shows every change at once, and saves when it stops for a moment. */
function Late({
  label,
  type,
  value,
  onChange,
  ...limits
}: {
  readonly label: string;
  readonly type: "color" | "number" | "range" | "text";
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly min?: number;
  readonly max?: number;
  readonly step?: number;
}) {
  const [draft, setDraft] = useState<{ text: string; timer: ReturnType<typeof setTimeout> }>();
  const change = (text: string) => {
    clearTimeout(draft?.timer);
    const timer = setTimeout(() => {
      onChange(text);
      // The saved value takes over by the time this goes.
      setTimeout(() => setDraft((now) => (now?.timer === timer ? undefined : now)), 1_500);
    }, 250);
    setDraft({ text, timer });
  };
  const shown = draft?.text ?? value;
  if (type === "text" || type === "number") {
    return (
      <Input
        size="sm"
        className="w-56 max-w-full"
        type={type}
        aria-label={label}
        value={shown}
        onChange={(event) => change(event.currentTarget.value)}
      />
    );
  }
  return (
    <span className="flex items-center gap-2">
      <input
        type={type}
        aria-label={label}
        value={shown}
        onChange={(event) => change(event.currentTarget.value)}
        className={
          type === "color"
            ? "h-7 w-12 cursor-pointer rounded-md border bg-transparent p-0.5"
            : "w-40 cursor-pointer accent-foreground"
        }
        {...limits}
      />
      {type === "range" ? (
        <span className="w-8 text-right text-xs text-muted-foreground tabular-nums">{shown}</span>
      ) : null}
    </span>
  );
}

/** For a plugin that lives in a project, so it can be kept in that project's Git. */
function LinkFolder({ onClose }: { readonly onClose: () => void }) {
  const [folder, setFolder] = useState("");
  return (
    <form
      className="flex items-center gap-2 px-3 py-3 sm:px-4"
      onSubmit={(event) => {
        event.preventDefault();
        void tellPlugins("link", { folder: folder.trim() }).then(onClose, failed);
      }}
    >
      <Input
        size="sm"
        className="flex-1"
        autoFocus
        aria-label="Folder of a plugin"
        placeholder="The plugin's folder, for example ~/projects/my-plugin"
        value={folder}
        onChange={(event) => setFolder(event.currentTarget.value)}
      />
      <Button size="sm" variant="outline" type="submit" disabled={folder.trim() === ""}>
        Add
      </Button>
      <Button size="sm" variant="ghost" onClick={onClose}>
        Cancel
      </Button>
    </form>
  );
}
