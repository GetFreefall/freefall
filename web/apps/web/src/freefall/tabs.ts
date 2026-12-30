/* oxlint-disable t3code/no-untranslated-copy -- Freefall is ours alone and stays English */
import { create } from "zustand";
import { useStore } from "zustand";

import { randomUUID } from "~/lib/utils";
import { builtInOn } from "./builtIn";
import { openFacePicker } from "./faces/faceStore";
import { IS_FREEFALL } from "./mode";
import { pluginStore, saveValues } from "./pluginApi";

/** The tabs above the list of chats. "All" is always there and is no tab in this list. */
export interface SidebarTab {
  readonly id: string;
  readonly name: string;
  /** "<environment>:<project>": every chat of these is in it, also new ones. */
  readonly projects: readonly string[];
  /** "<environment>:<thread>": chats that were put in one by one. */
  readonly threads: readonly string[];
}

/** What a tab has to know of a chat. */
export interface TabThread {
  readonly environmentId: string;
  readonly projectId: string;
  readonly id: string;
  readonly title?: string;
  readonly lineage?: { readonly rootThreadId: string };
}

/** Kept by the app's plugin program, so the phone has the same tabs. */
const STORE = "sidebar-tabs";
export const MOST_TABS = 20;
const NO_TABS: readonly SidebarTab[] = [];

const strings = (value: unknown): readonly string[] =>
  Array.isArray(value) ? value.filter((entry) => typeof entry === "string") : [];

export function readTabs(raw: unknown): readonly SidebarTab[] {
  if (!Array.isArray(raw)) return NO_TABS;
  return raw.flatMap((entry: Partial<Record<keyof SidebarTab, unknown>> | null) =>
    typeof entry?.id === "string" && typeof entry.name === "string"
      ? [
          {
            id: entry.id,
            name: entry.name,
            projects: strings(entry.projects),
            threads: strings(entry.threads),
          },
        ]
      : [],
  );
}

let lastRaw: unknown;
let lastTabs = NO_TABS;
/** The same list as long as nothing changed, so the sidebar does not draw itself again. */
function tabsNow(): readonly SidebarTab[] {
  const raw: unknown = pluginStore.getState().overview.values[STORE]?.list;
  if (raw !== lastRaw) {
    lastRaw = raw;
    lastTabs = readTabs(raw);
  }
  return lastTabs;
}

const CHOICE_KEY = "freefall:sidebar-tab";
/** Which tab is open is of this window's device alone. */
const useChoice = create<{ readonly id: string | null }>(() => ({
  id: IS_FREEFALL ? localStorage.getItem(CHOICE_KEY) : null,
}));
export function openTab(id: string | null) {
  if (id === null) localStorage.removeItem(CHOICE_KEY);
  else localStorage.setItem(CHOICE_KEY, id);
  useChoice.setState({ id });
}

export function useSidebarTabs(): {
  readonly tabs: readonly SidebarTab[];
  readonly open: SidebarTab | null;
} {
  const tabs = useStore(pluginStore, tabsNow);
  const id = useChoice((state) => state.id);
  return { tabs, open: tabs.find((tab) => tab.id === id) ?? null };
}

const save = (list: readonly SidebarTab[]) => saveValues(STORE, { list });

export function addTab(tab: Omit<SidebarTab, "id">): Promise<void> {
  const added = { ...tab, id: randomUUID() };
  const saved = save([...tabsNow(), added].slice(0, MOST_TABS));
  openTab(added.id);
  return saved;
}
export const changeTab = (id: string, change: Partial<Omit<SidebarTab, "id">>) =>
  save(tabsNow().map((tab) => (tab.id === id ? { ...tab, ...change } : tab)));
export const removeTab = (id: string) => save(tabsNow().filter((tab) => tab.id !== id));
export function moveTab(id: string, by: -1 | 1) {
  const next = [...tabsNow()];
  const from = next.findIndex((tab) => tab.id === id);
  const other = next[from + by];
  if (from < 0 || !other) return Promise.resolve();
  next[from + by] = next[from]!;
  next[from] = other;
  return save(next);
}

export const tabKeyOf = ({ environmentId, id }: Pick<TabThread, "environmentId" | "id">) =>
  `${environmentId}:${id}`;

/** Whether chats are in the tab, themselves or with their project. Work an agent started goes along. */
export function inTab(tab: SidebarTab): (thread: TabThread) => boolean {
  const projects = new Set(tab.projects);
  const threads = new Set(tab.threads);
  return (thread) =>
    projects.has(`${thread.environmentId}:${thread.projectId}`) ||
    threads.has(tabKeyOf(thread)) ||
    (thread.lineage !== undefined &&
      threads.has(`${thread.environmentId}:${thread.lineage.rootThreadId}`));
}

export function putInTab(id: string, threads: readonly TabThread[], put: boolean): Promise<void> {
  const tab = tabsNow().find((entry) => entry.id === id);
  if (!tab) return Promise.resolve();
  const keys = threads.map(tabKeyOf);
  const others = tab.threads.filter((key) => !keys.includes(key));
  return changeTab(id, { threads: put ? [...others, ...keys] : others });
}

/** A chat that has not started yet belongs to the tab that is open, and to no other. Null is All. */
export function moveDraftTo(id: string | null, draft: TabThread): Promise<void> {
  const key = tabKeyOf(draft);
  const tabs = tabsNow();
  const next = tabs.map((tab) => {
    const has = tab.threads.includes(key);
    if (tab.id === id) return inTab(tab)(draft) ? tab : { ...tab, threads: [...tab.threads, key] };
    return has ? { ...tab, threads: tab.threads.filter((entry) => entry !== key) } : tab;
  });
  return next.some((tab, at) => tab !== tabs[at]) ? save(next) : Promise.resolve();
}

/* What stands in the menu of a chat. */
interface TabMenuItem {
  readonly id: string;
  readonly label: string;
  readonly icon?: "folder" | "smile";
  readonly separatorBefore?: boolean;
  readonly children?: readonly TabMenuItem[];
}
const PUT = "freefall-tab:put:";
const TAKE = "freefall-tab:take:";
const NEW = "freefall-tab:new";
const FACE = "freefall-face";

/** The menu of a chat with the tabs in it, right after what else puts a chat somewhere. */
export function withTabItems<T extends { readonly id: string }>(
  items: readonly T[],
  threads: readonly TabThread[],
): readonly T[] {
  const ours = tabMenuItems(threads) as readonly TabMenuItem[] as unknown as readonly T[];
  if (IS_FREEFALL && threads.length === 1 && builtInOn("faces", pluginStore.getState().overview)) {
    const renames = items.findIndex(({ id }) => id === "rename") + 1;
    if (renames > 0) {
      const item: TabMenuItem = { id: FACE, label: "Change face…", icon: "smile" };
      items = items.toSpliced(renames, 0, item as unknown as T);
    }
  }
  const at = items.findLastIndex(({ id }) => id === "move-workspace" || id === "rename") + 1;
  return at === 0 ? [...items, ...ours] : [...items.slice(0, at), ...ours, ...items.slice(at)];
}

export function tabMenuItems(threads: readonly TabThread[]): readonly TabMenuItem[] {
  if (!IS_FREEFALL || threads.length === 0) return [];
  const tabs = tabsNow();
  const keys = threads.map(tabKeyOf);
  const holding = tabs.filter((tab) => keys.every((key) => tab.threads.includes(key)));
  const rest = tabs.filter((tab) => !holding.includes(tab) && !threads.every(inTab(tab)));
  return [
    {
      id: "freefall-tab",
      label: "Put in tab",
      icon: "folder",
      children: [
        ...rest.map((tab) => ({ id: PUT + tab.id, label: tab.name })),
        ...(tabs.length < MOST_TABS
          ? [{ id: NEW, label: "New tab…", separatorBefore: rest.length > 0 }]
          : []),
      ],
    },
    ...holding.map((tab) => ({ id: TAKE + tab.id, label: `Take out of ${tab.name}` })),
  ];
}

/** The window for a new tab, or for one that is changed. */
export const useTabEditor = create<{
  readonly editing: { readonly tab: SidebarTab | null; readonly threads: readonly string[] } | null;
}>(() => ({ editing: null }));
export const editTab = (tab: SidebarTab | null, threads: readonly TabThread[] = []) =>
  useTabEditor.setState({ editing: { tab, threads: threads.map(tabKeyOf) } });

/** Whether the click was on one of ours, and then does it. */
export function runTabMenuItem(clicked: string, threads: readonly TabThread[]): boolean {
  const [thread] = threads;
  if (clicked === FACE && thread) {
    openFacePicker(thread);
    return true;
  }
  if (!clicked.startsWith("freefall-tab")) return false;
  if (clicked === NEW) editTab(null, threads);
  else if (clicked.startsWith(PUT)) void putInTab(clicked.slice(PUT.length), threads, true);
  else if (clicked.startsWith(TAKE)) void putInTab(clicked.slice(TAKE.length), threads, false);
  return true;
}
