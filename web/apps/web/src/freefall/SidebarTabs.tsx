/* oxlint-disable t3code/no-untranslated-copy -- Freefall is ours alone and stays English */
import { type FormEvent, useEffect, useRef, useState } from "react";

import { PlusIcon } from "~/classicIcons";
import { ProjectFavicon } from "~/components/ProjectFavicon";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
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
import { toastManager } from "~/components/ui/toast";
import {
  composerDraftHasUserContent,
  type DraftId,
  useComposerDraftStore,
} from "~/composerDraftStore";
import { contextMenuSourceOf } from "~/contextMenuSource";
import { cn } from "~/lib/utils";
import { readLocalApi } from "~/localApi";
import type { SidebarProjectSnapshot } from "~/sidebarProjectGrouping";
import { usePhoneApp } from "./phone/phoneApp";
import {
  addTab,
  changeTab,
  editTab,
  inTab,
  moveTab,
  MOST_TABS,
  openTab,
  moveDraftTo,
  removeTab,
  type SidebarTab,
  type TabThread,
  useSidebarTabs,
  useTabEditor,
} from "./tabs";

const failed = (error: unknown) =>
  toastManager.add({
    type: "error",
    title: "The tabs could not be saved",
    description: error instanceof Error ? error.message : String(error),
  });

/** The chats of the open tab; the very same list while that is All. */
export function useThreadsOfTab<T extends TabThread>(threads: readonly T[], all: boolean) {
  const { open } = useSidebarTabs();
  const tab = all ? null : open;
  return { tab, listed: tab === null ? threads : threads.filter(inTab(tab)) };
}

/** Opens All for a chat the tab does not have, and puts a new chat in the tab it is made in. */
export function useTabFollowsRoute(route: {
  readonly key: string | null;
  readonly thread: TabThread | undefined;
  readonly draftId: DraftId | null;
  readonly draft:
    | {
        readonly environmentId: string;
        readonly projectId: string;
        readonly threadId: string;
      }
    | null
    | undefined;
}) {
  const { tabs, open } = useSidebarTabs();
  const seen = useRef<{ readonly key: string | null; readonly tab: string | null } | null>(null);
  const { key, thread, draftId, draft } = route;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- links, history and the palette open chats too, and only here is known what the tab shows
  useEffect(() => {
    // Not while the chat is still loading.
    if (tabs.length === 0 || (key !== null && !thread && !draft)) return;
    const before = seen.current;
    const tab = open?.id ?? null;
    // Only once for each time a chat or a tab is opened, so choosing a tab stays possible.
    if (before?.key === key && before.tab === tab) return;
    seen.current = { key, tab };
    if (key === null) return;
    if (draft && draftId !== null) {
      const made = { ...draft, id: draft.threadId };
      // "New chat" opens the empty one again that is already there, so its age says nothing.
      const written = composerDraftHasUserContent(
        useComposerDraftStore.getState().getComposerDraft(draftId),
      );
      if (!written) return void moveDraftTo(tab, made).catch(failed);
      if (open !== null && before !== null && before.key !== key && !inTab(open)(made))
        openTab(null);
    } else if (thread && open !== null && before !== null && before.key !== key) {
      if (!inTab(open)(thread)) openTab(null);
    }
  }, [key, thread, draftId, draft, tabs, open]);
}

/** Drafts have no row of their own in the list of chats, so the tab chooses them here. */
export function draftsOfTab<T extends string>(tab: SidebarTab | null, drafts: readonly T[]) {
  if (tab === null) return drafts;
  const { draftThreadsByThreadKey } = useComposerDraftStore.getState();
  const shows = inTab(tab);
  return drafts.filter((id) => {
    const draft = draftThreadsByThreadKey[id];
    return draft !== undefined && shows({ ...draft, id: draft.threadId });
  });
}

export function SidebarTabs({
  dotOf,
}: {
  /** The class of the dot for a tab that is not open: something in it wants attention. */
  readonly dotOf: (shows: (thread: TabThread) => boolean) => string | null;
}) {
  const { tabs, open } = useSidebarTabs();
  const isPhoneApp = usePhoneApp();
  const menu = async (tab: SidebarTab, event: React.MouseEvent) => {
    event.preventDefault();
    const position = { x: event.clientX, y: event.clientY };
    const at = tabs.indexOf(tab);
    const clicked = await readLocalApi()?.contextMenu.show(
      [
        { id: "edit", label: "Change tab…" },
        { id: "left", label: "Move left", disabled: at === 0 },
        { id: "right", label: "Move right", disabled: at === tabs.length - 1 },
        { id: "remove", label: "Remove tab", destructive: true, separatorBefore: true },
      ],
      position,
      contextMenuSourceOf(event),
    );
    if (clicked === "edit") editTab(tab);
    else if (clicked === "left") moveTab(tab.id, -1).catch(failed);
    else if (clicked === "right") moveTab(tab.id, 1).catch(failed);
    else if (clicked === "remove") removeTab(tab.id).catch(failed);
  };
  // Without tabs of your own this says nothing; on a phone "New tab" is in the menu above it.
  if (isPhoneApp && tabs.length === 0) return null;
  return (
    <div
      data-freefall-tabs=""
      className="flex items-center gap-1.5 px-(--sidebar-content-inset) pt-1.5 pb-1 [-webkit-app-region:no-drag]"
    >
      <div
        role="tablist"
        aria-label="Tabs with chats"
        className="flex min-w-0 flex-1 [scrollbar-width:none] gap-0.5 overflow-x-auto rounded-lg bg-input/40 p-0.5"
      >
        <TabButton name="All" isOpen={open === null} dot={null} onOpen={() => openTab(null)} />
        {tabs.map((tab) => (
          <TabButton
            key={tab.id}
            name={tab.name}
            isOpen={open?.id === tab.id}
            dot={open?.id === tab.id ? null : dotOf(inTab(tab))}
            onOpen={() => openTab(tab.id)}
            onEdit={() => editTab(tab)}
            onMenu={(event) => void menu(tab, event)}
          />
        ))}
      </div>
      {tabs.length < MOST_TABS ? (
        <Button
          size="icon-xs"
          variant="ghost-muted"
          aria-label="New tab"
          title="New tab"
          onClick={() => editTab(null)}
        >
          <PlusIcon />
        </Button>
      ) : null}
    </div>
  );
}

function TabButton({
  name,
  isOpen,
  dot,
  onOpen,
  onEdit,
  onMenu,
}: {
  readonly name: string;
  readonly isOpen: boolean;
  readonly dot: string | null;
  readonly onOpen: () => void;
  readonly onEdit?: () => void;
  readonly onMenu?: (event: React.MouseEvent) => void;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={isOpen}
      onClick={onOpen}
      onDoubleClick={onEdit}
      onContextMenu={onMenu}
      className={cn(
        "flex h-6 max-w-40 shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset pointer-coarse:h-8",
        isOpen
          ? "bg-background text-foreground shadow-xs dark:bg-input"
          : "text-sidebar-muted-foreground hover:text-sidebar-foreground",
      )}
    >
      <span className="truncate">{name}</span>
      {dot === null ? null : <span className={cn("size-1.5 shrink-0 rounded-full", dot)} />}
    </button>
  );
}

/** Makes a tab or changes one. */
export function SidebarTabEditor({
  groups,
}: {
  readonly groups: readonly SidebarProjectSnapshot[];
}) {
  const editing = useTabEditor((state) => state.editing);
  if (editing === null) return null;
  return (
    <Editor
      key={editing.tab?.id ?? "new"}
      tab={editing.tab}
      threads={editing.threads}
      groups={groups}
    />
  );
}

const refsOf = (group: SidebarProjectSnapshot) =>
  group.memberProjectRefs.map((ref) => `${ref.environmentId}:${ref.projectId}`);

function Editor({
  tab,
  threads,
  groups,
}: {
  readonly tab: SidebarTab | null;
  readonly threads: readonly string[];
  readonly groups: readonly SidebarProjectSnapshot[];
}) {
  const [name, setName] = useState(tab?.name ?? "");
  const [projects, setProjects] = useState<readonly string[]>(tab?.projects ?? []);
  const close = () => useTabEditor.setState({ editing: null });
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (name.trim() === "") return;
    const next = { name: name.trim(), projects };
    (tab ? changeTab(tab.id, next) : addTab({ ...next, threads })).catch(failed);
    close();
  };
  const chats = tab?.threads.length ?? threads.length;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogPopup className="max-w-md">
        <form onSubmit={save} className="contents">
          <DialogHeader>
            <DialogTitle>{tab ? "Change tab" : "New tab"}</DialogTitle>
            <DialogDescription>
              {chats > 0
                ? `Has ${chats} ${chats === 1 ? "chat" : "chats"} you put in it, and every chat of the projects you choose here.`
                : "Shows every chat of the projects you choose. To put in a single chat, right-click it in the list."}
            </DialogDescription>
          </DialogHeader>
          <DialogPanel>
            <Input
              autoFocus
              aria-label="Name of the tab"
              placeholder="Name, such as Team"
              maxLength={40}
              value={name}
              onChange={(event) => setName(event.currentTarget.value)}
            />
            <ul className="m-0 mt-4 flex list-none flex-col p-0">
              {groups.map((group) => {
                const refs = refsOf(group);
                const checked = refs.some((ref) => projects.includes(ref));
                return (
                  <li key={group.projectKey}>
                    <label className="flex min-h-8 cursor-pointer items-center gap-2.5 rounded-md px-1 text-sm hover:bg-accent">
                      <Checkbox
                        checked={checked}
                        onCheckedChange={(on) =>
                          setProjects([
                            ...projects.filter((ref) => !refs.includes(ref)),
                            ...(on === true ? refs : []),
                          ])
                        }
                      />
                      <ProjectFavicon project={group} className="size-4 shrink-0" />
                      <span className="min-w-0 flex-1 truncate">{group.displayName}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </DialogPanel>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={close}>
              Cancel
            </Button>
            <Button type="submit" disabled={name.trim() === ""}>
              {tab ? "Save" : "Make tab"}
            </Button>
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
  );
}
