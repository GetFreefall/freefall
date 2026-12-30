/* oxlint-disable t3code/no-untranslated-copy -- Freefall is ours alone and stays English */
import type { AppRouter } from "../router";
import type { ScopedThreadRef } from "@t3tools/contracts";
import type { ComponentType } from "react";
import { createStore } from "zustand/vanilla";
import { useStore } from "zustand";

import { toastManager } from "~/components/ui/toast";
import { useRightPanelStore } from "~/rightPanelStore";
import { PluginCard } from "./maker/PluginCard";
import { openPluginMaker } from "./maker/makePlugin";
import { openChat } from "./openChat";
import {
  askJson,
  type Plugin,
  type PluginOverview,
  followPlugins,
  pluginStore,
  settingsOf,
  storeForPlugin,
} from "./pluginApi";

export interface RenderInfo {
  readonly thread: string | null;
  /** What stands in the block, for a chat block. */
  readonly text?: string;
}
type Cleanup = (() => void) | void;
/** What a component of a plugin gets. Which ones are there depends on the place. */
export interface ViewProps {
  readonly threadRef?: ScopedThreadRef | null;
  readonly text?: string;
  readonly [name: string]: unknown;
}
export type Render = (element: HTMLElement, info: RenderInfo) => Cleanup | Promise<Cleanup>;

export interface PluginView {
  /** "<plugin>/<id>", unique among all plugins. */
  readonly key: string;
  readonly plugin: string;
  readonly title: string;
  readonly icon: string;
  /** Neither of these two while the plugin's code has not loaded. */
  readonly render?: Render | undefined;
  /** A React component, for a plugin that is built with our kit. */
  readonly component?: ComponentType<ViewProps> | undefined;
  /** A page that draws its own top bar. */
  readonly whole?: boolean;
}
export interface PluginCommand {
  readonly key: string;
  readonly title: string;
  readonly search: readonly string[];
  readonly run: () => void;
}

interface Registered {
  readonly panels: readonly PluginView[];
  readonly pages: readonly PluginView[];
  readonly commands: readonly PluginCommand[];
  /** In the card with details beside a chat. */
  readonly sections: readonly PluginView[];
  /** Above the page in the browser beside a chat. */
  readonly browserBars: readonly PluginView[];
  /** By the language of the code block. */
  readonly chatBlocks: Readonly<Record<string, PluginView>>;
  /** What went wrong while a plugin loaded or ran, by its id. */
  readonly errors: Readonly<Record<string, string>>;
  /** How long the code of a plugin took to load, by its id. */
  readonly loaded: Readonly<Record<string, number>>;
}

export const registry = createStore<Registered>(() => ({
  panels: [],
  pages: [],
  commands: [],
  sections: [],
  browserBars: [],
  chatBlocks: {},
  errors: {},
  loaded: {},
}));
export const useRegistry = <T>(select: (state: Registered) => T) => useStore(registry, select);

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

export function pluginFailed(plugin: string, error: unknown) {
  console.error(`Plugin ${plugin}:`, error);
  registry.setState(({ errors }) => ({ errors: { ...errors, [plugin]: messageOf(error) } }));
}

interface ViewOptions {
  readonly id?: string;
  readonly title?: string;
  readonly icon?: string;
  readonly render?: Render;
  readonly component?: ComponentType<ViewProps>;
  readonly whole?: boolean;
}

const without = <T>(record: Readonly<Record<string, T>>, key: string) => {
  const { [key]: _gone, ...rest } = record;
  return rest;
};

type List = "panels" | "pages" | "commands" | "sections" | "browserBars";
/** Takes the place of what has the same key, so a plugin that loads does not move its buttons. */
function put(list: List, entry: PluginView | PluginCommand, onStop: (stop: () => void) => void) {
  registry.setState((state) => {
    const there: readonly (PluginView | PluginCommand)[] = state[list];
    const has = there.some(({ key }) => key === entry.key);
    return {
      [list]: has
        ? there.map((other) => (other.key === entry.key ? entry : other))
        : [...there, entry],
    };
  });
  onStop(() =>
    registry.setState((state) => {
      const there: readonly (PluginView | PluginCommand)[] = state[list];
      return { [list]: there.filter((other) => other !== entry) };
    }),
  );
}
function putChatBlock(language: string, entry: PluginView, onStop: (stop: () => void) => void) {
  registry.setState(({ chatBlocks }) => ({ chatBlocks: { ...chatBlocks, [language]: entry } }));
  onStop(() =>
    registry.setState(({ chatBlocks }) =>
      chatBlocks[language] === entry ? { chatBlocks: without(chatBlocks, language) } : {},
    ),
  );
}

let router: AppRouter | undefined;

export function openPluginPanel(panel: PluginView) {
  const threadRef = openChat()?.threadRef;
  if (!threadRef) throw new Error("No chat is open to show it beside");
  useRightPanelStore.getState().openPlugin(threadRef, panel.key, panel.title);
}
export const openPluginPage = ({ key }: Pick<PluginView, "key">) => {
  const [plugin = "", page = ""] = key.split("/");
  void router?.navigate({ to: "/plugin/$plugin/$page", params: { plugin, page } });
};

const fileOf = (plugin: Plugin, path: string) =>
  `/plugin-files/${plugin.id}/@${plugin.hash}/${path.split("/").map(encodeURIComponent).join("/")}`;

/** What plugins get. resources/freefall/PLUGINS.md is its documentation: change both. */
function makeApp(plugin: Plugin, overview: PluginOverview, onStop: (stop: () => void) => void) {
  const guarded =
    <A extends unknown[]>(run: (...args: A) => unknown) =>
    (...args: A) => {
      try {
        const result = run(...args);
        if (result instanceof Promise) result.catch((error) => pluginFailed(plugin.id, error));
      } catch (error) {
        pluginFailed(plugin.id, error);
      }
    };
  const view = (options: ViewOptions, what: string): PluginView => {
    if (!options?.id || (typeof options.render !== "function" && !options.component)) {
      throw new Error(`${what} needs an "id" and a "render" function`);
    }
    return {
      key: `${plugin.id}/${options.id}`,
      plugin: plugin.id,
      title: options.title ?? plugin.name,
      icon: options.icon ?? "",
      render: options.render,
      component: options.component,
      whole: options.whole === true,
    };
  };
  const add = (list: List, entry: PluginView | PluginCommand) => put(list, entry, onStop);
  const stored = () => askJson<Record<string, unknown>>(`data?id=${plugin.id}`);
  return {
    id: plugin.id,
    settings: settingsOf(plugin.id, plugin.settings, overview),
    panel: (options: ViewOptions) => add("panels", view(options, "A panel")),
    page: (options: ViewOptions) => add("pages", view(options, "A page")),
    section: (options: ViewOptions) => add("sections", view(options, "A section")),
    browserBar: (options: ViewOptions) => add("browserBars", view(options, "A browser bar")),
    command(options: {
      readonly id?: string;
      readonly title?: string;
      readonly search?: readonly string[];
      readonly run?: () => unknown;
    }) {
      const { id, title, run } = options;
      if (!id || !title || typeof run !== "function") {
        throw new Error('A command needs an "id", a "title" and a "run" function');
      }
      const entry: PluginCommand = {
        key: `${plugin.id}/${id}`,
        title,
        search: [plugin.name, ...(options.search ?? [])],
        run: guarded(run),
      };
      add("commands", entry);
    },
    chatBlock(language: string, how: Render | ComponentType<ViewProps>, kind?: "component") {
      const options =
        kind === "component"
          ? { component: how as ComponentType<ViewProps> }
          : { render: how as Render };
      const entry = view({ id: language, title: plugin.name, ...options }, "A chat block");
      putChatBlock(language, entry, onStop);
    },
    /** A clock that stands still while the window is hidden. */
    every(ms: number, run: () => unknown) {
      const tick = guarded(run);
      const timer = setInterval(
        () => {
          if (document.visibilityState === "visible") tick();
        },
        Math.max(250, ms),
      );
      onStop(() => clearInterval(timer));
    },
    style(css: string) {
      const element = document.createElement("style");
      element.textContent = css;
      document.head.append(element);
      onStop(() => element.remove());
    },
    chat: {
      write(text: string) {
        const composer = openChat()?.composer.current;
        if (!composer?.insertTextAtEnd(String(text), { ensureLeadingBoundary: true })) {
          throw new Error("No chat is open to write in");
        }
      },
    },
    toast({ title, text, kind }: { title: string; text?: string; kind?: string }) {
      toastManager.add({
        type: kind === "error" || kind === "success" ? kind : "info",
        title,
        ...(text === undefined ? {} : { description: text }),
      });
    },
    openPanel(id: string) {
      const panel = registry.getState().panels.find(({ key }) => key === `${plugin.id}/${id}`);
      if (!panel) throw new Error(`There is no panel "${id}"`);
      openPluginPanel(panel);
    },
    openPage(id: string) {
      openPluginPage({ key: `${plugin.id}/${id}` });
    },
    storage: {
      get: async (key: string) => (await stored())[key] ?? null,
      set: (key: string, value: unknown, most?: number) =>
        storeForPlugin(plugin.id, key, value, most),
    },
    router: () => router,
    file: (path: string) => fileOf(plugin, path),
    onStop: (stop: () => void) => onStop(guarded(stop)),
  };
}
export type PluginApp = ReturnType<typeof makeApp>;

interface Active {
  readonly version: string;
  readonly stop: () => void;
  /** Loads the code, once. */
  readonly wake: () => Promise<void>;
}
const active = new Map<string, Active>();

/** For what is only named so far: its code loads now that somebody wants to see it. */
export const wakePlugin = (id: string) => active.get(id)?.wake() ?? Promise.resolve();

interface PluginModule {
  /** The parts of the app it is built against. */
  readonly needs?: readonly string[];
  readonly default?: (app: PluginApp) => unknown;
}

const idle = () =>
  new Promise<void>((resolve) => {
    if (typeof requestIdleCallback === "function") {
      requestIdleCallback(() => resolve(), { timeout: 3_000 });
    } else setTimeout(resolve, 200);
  });
let line: Promise<void> = Promise.resolve();
/** One after another and only when the app has nothing else to do, so ten plugins do not slow its start. */
const inLine = (run: () => Promise<void>) => {
  line = line.then(idle).then(run);
};

function start(plugin: Plugin, overview: PluginOverview, version: string) {
  const stops: (() => void)[] = [];
  let stopped = false;
  const onStop = (stop: () => void) => {
    if (stopped) stop();
    else stops.push(stop);
  };
  const load = async () => {
    if (stopped || plugin.main === null) return;
    const began = performance.now();
    try {
      const module = (await import(/* @vite-ignore */ fileOf(plugin, plugin.main))) as PluginModule;
      if (typeof module.default !== "function") {
        throw new Error("main.js has no `export default function (app) { … }`");
      }
      if (module.needs) await (await import("./kit")).giveKit(module.needs);
      if (stopped) return;
      await module.default(makeApp(plugin, overview, onStop));
    } catch (error) {
      pluginFailed(plugin.id, error);
    }
    const took = Math.round(performance.now() - began);
    if (!stopped) {
      registry.setState(({ loaded }) => ({ loaded: { ...loaded, [plugin.id]: took } }));
    }
  };
  let loading: Promise<void> | undefined;
  const wake = () => (loading ??= load());
  active.set(plugin.id, {
    version,
    wake,
    stop() {
      stopped = true;
      for (const stop of stops.toReversed()) stop();
    },
  });
  registry.setState(({ errors, loaded }) => ({
    errors: without(errors, plugin.id),
    loaded: without(loaded, plugin.id),
  }));
  if (plugin.style !== null) {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = fileOf(plugin, plugin.style);
    document.head.append(link);
    onStop(() => link.remove());
  }
  if (plugin.main === null) return;
  // An older app does not send these two.
  const { shows, startup } = plugin;
  if (!shows) return inLine(wake);
  const named = ({ id, title, icon }: { id: string; title: string; icon: string }) => ({
    key: `${plugin.id}/${id}`,
    plugin: plugin.id,
    title,
    icon,
  });
  for (const panel of shows.panels) put("panels", named(panel), onStop);
  for (const page of shows.pages) put("pages", named(page), onStop);
  for (const { id, title, search } of shows.commands) {
    const key = `${plugin.id}/${id}`;
    const waiting: PluginCommand = {
      key,
      title,
      search: [plugin.name, ...search],
      run: () =>
        void wake().then(() => {
          const real = registry.getState().commands.find((command) => command.key === key);
          if (real && real !== waiting) real.run();
        }),
    };
    put("commands", waiting, onStop);
  }
  for (const language of shows.chatBlocks) {
    putChatBlock(language, named({ id: language, title: plugin.name, icon: "" }), onStop);
  }
  if (startup) inLine(wake);
}

/** Loads what is on, again when a file or setting changed, and takes away what is not. */
function follow({ overview, reachable }: { overview: PluginOverview; reachable: boolean | null }) {
  // While the program behind it starts again, plugins stay as they are.
  if (reachable !== true) return;
  const wanted = new Map(
    overview.plugins
      .filter((plugin) => overview.on[plugin.id] === true && plugin.error === null)
      .map((plugin) => [plugin.id, plugin]),
  );
  for (const [id, running] of active) {
    const plugin = wanted.get(id);
    if (plugin && versionOf(plugin, overview) === running.version) continue;
    running.stop();
    active.delete(id);
  }
  for (const [id, plugin] of wanted) {
    if (!active.has(id)) start(plugin, overview, versionOf(plugin, overview));
  }
}
const versionOf = (plugin: Plugin, overview: PluginOverview) =>
  `${plugin.hash}:${JSON.stringify(overview.values[plugin.id] ?? {})}`;

/** The plugin maker is built in, and shows itself in the same places as a plugin. */
function startMaker(): () => void {
  const stops: (() => void)[] = [];
  const onStop = (run: () => void) => void stops.push(run);
  putChatBlock(
    "freefall-plugin",
    { key: "maker/card", plugin: "maker", title: "Plugin", icon: "", component: PluginCard },
    onStop,
  );
  const make: PluginCommand = {
    key: "maker/make",
    title: "Make a plugin",
    search: ["build", "agent", "create", "extension"],
    run: openPluginMaker,
  };
  put("commands", make, onStop);
  return () => {
    for (const run of stops) run();
  };
}

export function startPlugins(appRouter: AppRouter): () => void {
  router = appRouter;
  const stopMaker = startMaker();
  const unsubscribe = pluginStore.subscribe(follow);
  const stopFollowing = followPlugins();
  return () => {
    stopMaker();
    unsubscribe();
    stopFollowing();
    for (const { stop } of active.values()) stop();
    active.clear();
  };
}
