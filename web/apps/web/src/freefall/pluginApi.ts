import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";

import { IS_FREEFALL } from "./mode";

/** Answered by the app itself (resources/freefall/host.mjs). */
const API = "/plugin-api";
/** The app answers when there is news, or after 25 seconds without. */
const NEWS_TIMEOUT_MS = 40_000;
const RETRY_MS = 4_000;
const CACHE_KEY = "freefall:plugins";

export type SettingValue = string | number | boolean;

export interface PluginSetting {
  readonly key: string;
  readonly label?: string;
  readonly hint?: string;
  readonly type: "switch" | "text" | "number" | "choice" | "color";
  readonly default?: SettingValue;
  readonly options?: readonly (string | { readonly value: string; readonly label: string })[];
  readonly min?: number;
  readonly max?: number;
  readonly step?: number;
}

export interface PluginService {
  readonly name: string;
  readonly port: number | null;
  /** Runs only while something of the plugin is open. */
  readonly whenUsed: boolean;
  /** "elsewhere": somebody started it outside the app, and the app leaves it alone. */
  readonly status: "off" | "running" | "stopped" | "elsewhere";
  readonly problem: string | null;
  readonly log: string;
}

interface ShownView {
  readonly id: string;
  readonly title: string;
  readonly icon: string;
  readonly search: readonly string[];
}
/** What a plugin has to show, known before any of its code runs. */
export interface PluginShows {
  readonly panels: readonly ShownView[];
  readonly pages: readonly ShownView[];
  readonly commands: readonly ShownView[];
  readonly chatBlocks: readonly string[];
}

export interface Plugin {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly version: string;
  /** Not for everybody yet. */
  readonly beta: boolean;
  /** Its owner keeps it out of the marketplace. An older host does not say. */
  readonly private?: boolean;
  readonly shows: PluginShows | null;
  readonly startup: boolean;
  readonly folder: string;
  readonly linked: boolean;
  readonly main: string | null;
  readonly style: string | null;
  readonly hash: string;
  /** What keeps it from working on Windows, Mac and Linux alike. An older host does not say. */
  readonly notes?: readonly string[];
  readonly error: string | null;
  /** It came from the marketplace. */
  readonly market?: boolean;
  /** The newer version that is there. */
  readonly newer?: string | null;
  readonly settings: readonly PluginSetting[];
  readonly services: readonly PluginService[];
}

export interface PluginOverview {
  /** Goes up with every change. */
  readonly version: number;
  readonly folder: string;
  readonly on: Readonly<Record<string, boolean>>;
  readonly values: Readonly<Record<string, Readonly<Record<string, SettingValue>>>>;
  readonly plugins: readonly Plugin[];
}

export const NOTHING: PluginOverview = { version: 0, folder: "", on: {}, values: {}, plugins: [] };

function remembered(): PluginOverview {
  try {
    // Only what the parts of the app itself need for the first picture; plugins load after an answer.
    const { on, values } = JSON.parse(localStorage.getItem(CACHE_KEY) ?? "{}");
    return { ...NOTHING, on: on ?? {}, values: values ?? {} };
  } catch {
    return NOTHING;
  }
}

interface PluginState {
  readonly overview: PluginOverview;
  /** Null until the first answer, then whether the app's plugin program answers. */
  readonly reachable: boolean | null;
}

export const pluginStore = createStore<PluginState>(() => ({
  overview: IS_FREEFALL ? remembered() : NOTHING,
  reachable: null,
}));

function accept(text: string) {
  const overview = JSON.parse(text) as PluginOverview;
  const state = pluginStore.getState();
  if (overview.version > state.overview.version) {
    pluginStore.setState({ overview, reachable: true });
    localStorage.setItem(CACHE_KEY, JSON.stringify({ on: overview.on, values: overview.values }));
  } else if (state.reachable !== true) pluginStore.setState({ reachable: true });
}

const errorOf = (text: string, status: number) => {
  try {
    return (JSON.parse(text) as { error?: string }).error ?? `HTTP ${status}`;
  } catch {
    return `HTTP ${status}`;
  }
};

async function ask(path: string, init?: RequestInit): Promise<string> {
  const response = await fetch(`${API}/${path}`, { signal: AbortSignal.timeout(20_000), ...init });
  const text = await response.text();
  if (!response.ok) throw new Error(errorOf(text, response.status));
  return text;
}
const post = (body: BodyInit): RequestInit => ({ method: "POST", body });

export async function askJson<T>(path: string): Promise<T> {
  return JSON.parse(await ask(path)) as T;
}

export async function postJson<T>(path: string, body: object, ms = 20_000): Promise<T> {
  const signal = AbortSignal.timeout(ms);
  return JSON.parse(await ask(path, { ...post(JSON.stringify(body)), signal })) as T;
}

/** Answers with the new state of affairs. */
export async function tellPlugins(action: string, body: object): Promise<void> {
  accept(await ask(action, post(JSON.stringify(body))));
}

/** Remembers a value for a plugin. With `most`, only that many keys stay and the oldest go. */
export async function storeForPlugin(id: string, key: string, value: unknown, most?: number) {
  await ask("store", post(JSON.stringify({ id, key, value: value ?? null, most })));
}

/** A plugin that somebody sent as a file. Answers with its id. */
export async function installPlugin(file: Blob): Promise<string> {
  const text = await ask("install", {
    ...post(await file.arrayBuffer()),
    signal: AbortSignal.timeout(120_000),
  });
  accept(text);
  return (JSON.parse(text) as { readonly installed: string }).installed;
}

/** A plugin in the marketplace, see resources/freefall/market.mjs. */
export interface MarketPlugin {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly version: string;
  readonly maker: string;
  /** The day of its last change. */
  readonly updated: string;
  readonly picture: string | null;
  readonly can: {
    readonly program: boolean;
    readonly agents: boolean;
    readonly internet: boolean;
    readonly addresses: readonly string[];
  };
}
/** With a `problem` the list is what we read the last time, or empty. */
export const readMarket = () =>
  askJson<{ readonly plugins: readonly MarketPlugin[]; readonly problem: string | null }>("market");
export const marketPicture = ({ id, version }: MarketPlugin) =>
  `${API}/market-picture?id=${encodeURIComponent(id)}&version=${encodeURIComponent(version)}`;
/** Adds a plugin from the marketplace, or its newer version. */
export async function installMarketPlugin(id: string): Promise<void> {
  accept(
    await ask("market-install", {
      ...post(JSON.stringify({ id })),
      signal: AbortSignal.timeout(120_000),
    }),
  );
}

/** What stands in a plugin's file before it goes to somebody, see resources/freefall/share.mjs. */
export interface PluginShare {
  readonly file: string;
  readonly files: number;
  readonly bytes: number;
  readonly leftOut: readonly string[];
  /** Worth a look first. */
  readonly notes: readonly string[];
  /** Why it cannot be made at all. */
  readonly problem: string | null;
}
export const lookAtShare = (folder: string) =>
  askJson<PluginShare>(`share?folder=${encodeURIComponent(folder)}`);

/** The plugin as a file for somebody else. */
export async function packPlugin(folder: string): Promise<Blob> {
  const response = await fetch(`${API}/pack?folder=${encodeURIComponent(folder)}`, {
    signal: AbortSignal.timeout(120_000),
  });
  if (!response.ok) throw new Error(errorOf(await response.text(), response.status));
  return response.blob();
}

let saving: Promise<unknown> = Promise.resolve();
/** Shows the new values at once and saves them, one after another. */
export function saveValues(id: string, values: Readonly<Record<string, unknown>>): Promise<void> {
  const { overview } = pluginStore.getState();
  const merged = { ...overview.values[id], ...values } as Record<string, SettingValue>;
  pluginStore.setState({
    overview: { ...overview, values: { ...overview.values, [id]: merged } },
  });
  const saved = saving.then(() => tellPlugins("settings", { id, values }));
  saving = saved.catch(() => undefined);
  return saved;
}

const inUse = new Map<string, number>();
let askAgain = () => {};
/** While something of a plugin is open, its programs that only run then stay on. */
export function keepPluginInUse(id: string): () => void {
  const count = inUse.get(id) ?? 0;
  inUse.set(id, count + 1);
  if (count === 0) askAgain();
  return () => {
    const left = (inUse.get(id) ?? 1) - 1;
    if (left > 0) inUse.set(id, left);
    else inUse.delete(id);
  };
}

const untilVisible = (signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    if (document.visibilityState === "visible" || signal.aborted) return resolve();
    const listening = new AbortController();
    const done = () => {
      if (document.visibilityState !== "visible" && !signal.aborted) return;
      listening.abort();
      resolve();
    };
    document.addEventListener("visibilitychange", done, { signal: listening.signal });
    signal.addEventListener("abort", done, { signal: listening.signal });
  });
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** One question that waits for its answer, instead of many: nothing happens while nothing changes. */
export function followPlugins(): () => void {
  const stopped = new AbortController();
  let asking = new AbortController();
  askAgain = () => asking.abort();
  void (async () => {
    for (;;) {
      await untilVisible(stopped.signal);
      if (stopped.signal.aborted) return;
      asking = new AbortController();
      const since = pluginStore.getState().overview.version;
      try {
        const text = await ask(`plugins?since=${since}&using=${[...inUse.keys()].join()}`, {
          signal: AbortSignal.any([
            stopped.signal,
            asking.signal,
            AbortSignal.timeout(NEWS_TIMEOUT_MS),
          ]),
        });
        if (text === "") {
          if (pluginStore.getState().reachable !== true) pluginStore.setState({ reachable: true });
        } else {
          accept(text);
          // An answer without anything new must not become a race.
          if (pluginStore.getState().overview.version === since) await pause(RETRY_MS);
        }
      } catch {
        if (asking.signal.aborted || stopped.signal.aborted) continue;
        if (pluginStore.getState().reachable !== false) pluginStore.setState({ reachable: false });
        await pause(RETRY_MS);
      }
    }
  })();
  return () => {
    askAgain = () => {};
    stopped.abort();
  };
}

export const usePlugins = () => useStore(pluginStore);

/** A plugin's values with the defaults filled in. */
export function settingsOf(
  id: string,
  settings: readonly PluginSetting[],
  overview: PluginOverview,
): Record<string, SettingValue | undefined> {
  const own = overview.values[id];
  return Object.fromEntries(
    settings.map((setting) => [setting.key, own?.[setting.key] ?? setting.default]),
  );
}
