/* oxlint-disable t3code/no-untranslated-copy -- Freefall is ours alone and stays English */
import { useLocation, useNavigate, useRouter } from "@tanstack/react-router";
import type { EnvironmentId } from "@t3tools/contracts";
import type { MouseEvent, ReactNode } from "react";

import {
  ChartNoAxesColumnIcon,
  ChevronLeftIcon,
  EllipsisIcon,
  MessagesSquareIcon,
  PlusIcon,
  SettingsIcon,
} from "~/classicIcons";
import { openCommandPalette } from "~/commandPaletteBus";
import { readIssueListPreferences } from "~/components/issue/issueListPreferences";
import { IssueGlyph } from "~/components/issue/issuePresentation";
import { PullRequestGlyph } from "~/components/pullRequest/pullRequestIcons";
import { readPullRequestListPreferences } from "~/components/pullRequest/pullRequestListPreferences";
import { Menu, MenuItem, MenuItemLabel, MenuPopup, MenuTrigger } from "~/components/ui/menu";
import { useHiddenNavigationEntries } from "~/hooks/useHiddenNavigationEntries";
import { useScratchProject } from "~/hooks/useScratchProject";
import { useEnvironment, useIssuesSupported, usePullRequestsSupported } from "~/state/environments";
import { textDirection } from "~/textDirection";
import { PluginIcon } from "../PluginHost";
import { useRegistry } from "../runtime";
import { editTab } from "../tabs";
import { openPhoneTab, phoneBack, usePluginTab } from "./phoneApp";

function Tab({
  icon,
  name,
  href,
  open,
}: {
  readonly icon: ReactNode;
  readonly name: string;
  readonly href: string;
  readonly open: boolean;
}) {
  const router = useRouter();
  return (
    <button
      type="button"
      aria-current={open ? "page" : undefined}
      onClick={() => openPhoneTab(router, href)}
    >
      {icon}
      <span>{name}</span>
    </button>
  );
}

/** At the bottom of the list of chats and of the other main pages. */
export function PhoneTabBar() {
  const path = useLocation({ select: (location) => location.pathname });
  const plugin = usePluginTab();
  const scratch = useScratchProject();
  const newChat = () => {
    const on = scratch.scratchEnvironmentId(null);
    if (on === null) openCommandPalette({ open: "new-thread-in" });
    else void scratch.startScratchThread(on);
  };
  return (
    <div data-phone-bar="">
      <nav aria-label="Main pages" data-phone-glass="">
        <Tab icon={<MessagesSquareIcon />} name="Chats" href="/" open={path === "/"} />
        {plugin ? (
          <Tab
            icon={<PluginIcon svg={plugin.icon} />}
            name={plugin.title}
            href={`/plugin/${plugin.key}`}
            open={path === `/plugin/${plugin.key}`}
          />
        ) : null}
        <Tab icon={<ChartNoAxesColumnIcon />} name="Usage" href="/usage" open={path === "/usage"} />
        <Tab icon={<SettingsIcon />} name="Settings" href="/settings" open={path === "/settings"} />
      </nav>
      <button type="button" aria-label="New chat" data-phone-glass="" onClick={newChat}>
        <PlusIcon />
      </button>
    </div>
  );
}

export function PhoneRoundButton({
  label,
  onClick,
}: {
  readonly label: string;
  readonly onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      data-phone-back=""
      data-phone-glass=""
      onClick={onClick}
    >
      <ChevronLeftIcon />
    </button>
  );
}

export function PhonePanelBack({ onBack }: { readonly onBack: () => void }) {
  return <PhoneRoundButton label="Back to the chat" onClick={onBack} />;
}

export function PhoneBackButton() {
  const router = useRouter();
  return <PhoneRoundButton label="Back" onClick={() => phoneBack(router)} />;
}

/** What has no place of its own in the bar. */
export function PhoneMoreMenu() {
  const navigate = useNavigate();
  const [hidden] = useHiddenNavigationEntries();
  const pullRequests = usePullRequestsSupported() && !hidden.includes("pullRequests");
  const issues = useIssuesSupported() && !hidden.includes("issues");
  const plugins = useRegistry((state) => state.pages).slice(1);
  return (
    <Menu>
      <MenuTrigger render={<button type="button" aria-label="More" data-phone-icon="" />}>
        <EllipsisIcon />
      </MenuTrigger>
      <MenuPopup align="end">
        <MenuItem onClick={() => editTab(null)}>
          <PlusIcon />
          <MenuItemLabel>New tab…</MenuItemLabel>
        </MenuItem>
        {pullRequests ? (
          <MenuItem
            onClick={() =>
              void navigate({ to: "/pull-requests", search: readPullRequestListPreferences() })
            }
          >
            <PullRequestGlyph.pullRequest />
            <MenuItemLabel>Pull requests</MenuItemLabel>
          </MenuItem>
        ) : null}
        {issues ? (
          <MenuItem
            onClick={() => void navigate({ to: "/issues", search: readIssueListPreferences() })}
          >
            <IssueGlyph.issue />
            <MenuItemLabel>Issues</MenuItemLabel>
          </MenuItem>
        ) : null}
        {plugins.map((page) => (
          <MenuItem key={page.key} onClick={() => void navigate({ href: `/plugin/${page.key}` })}>
            <PluginIcon svg={page.icon} className="size-4" />
            <MenuItemLabel>{page.title}</MenuItemLabel>
          </MenuItem>
        ))}
      </MenuPopup>
    </Menu>
  );
}

/** The name of a chat, with its project and computer under it. A tap opens the chat's menu. */
export function PhoneChatTitle({
  title,
  project,
  environmentId,
  parent,
  onOpenMenu,
}: {
  readonly title: string;
  readonly project: string | undefined;
  readonly environmentId: EnvironmentId;
  readonly parent: { readonly title: string; readonly open: () => void } | null;
  readonly onOpenMenu: ((event: MouseEvent<HTMLButtonElement>) => void) | undefined;
}) {
  const machine = useEnvironment(environmentId)?.label;
  const about = [project, machine].filter(Boolean).join(" · ");
  return (
    <div data-phone-chat-title="">
      <button type="button" disabled={onOpenMenu === undefined} onClick={onOpenMenu}>
        <h2 dir={textDirection(title)}>{title}</h2>
        {parent ? null : <span>{about}</span>}
      </button>
      {parent ? (
        <button type="button" onClick={parent.open}>
          <span>↑ {parent.title}</span>
        </button>
      ) : null}
    </div>
  );
}

export const PhoneChatsTitle = () => <h1 data-phone-title="">Chats</h1>;
