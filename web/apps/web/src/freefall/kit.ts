/* oxlint-disable no-restricted-imports -- hands whole parts of the app to plugins, not their styles to a component */
import * as React from "react";
import * as ReactCompilerRuntime from "react/compiler-runtime";
import * as ReactJsx from "react/jsx-runtime";
import * as ReactDom from "react-dom";
import * as Router from "@tanstack/react-router";
import * as Zustand from "zustand";

import * as ApprovalForm from "~/approval/ApprovalForm";
import * as ApprovalMedia from "~/approval/ApprovalMedia";
import * as SplitHandle from "~/approval/SplitHandle";
import * as AssetUrls from "~/assets/assetUrls";
import * as BrowserRecording from "~/browser/browserRecording";
import * as ChatMarkdownMedia from "~/components/chat/ChatMarkdownMedia";
import * as ThreadDetailsControl from "~/components/chat/ThreadDetailsControl";
import * as ThreadDetailsSection from "~/components/chat/ThreadDetailsSection";
import * as TimelineRowContext from "~/components/chat/timelineRowContext";
import * as ThreadDetailsStyles from "~/components/chat/threadDetailsPanelStyles";
import * as InlineAudioPreview from "~/components/files/InlineAudioPreview";
import * as PageEmptyState from "~/components/PageEmptyState";
import * as OpenPreviewSession from "~/components/preview/openPreviewSession";
import * as SecretInput from "~/components/settings/SecretInput";
import * as Badge from "~/components/ui/badge";
import * as Button from "~/components/ui/button";
import * as Dialog from "~/components/ui/dialog";
import * as Input from "~/components/ui/input";
import * as Menu from "~/components/ui/menu";
import * as Popover from "~/components/ui/popover";
import * as RefreshIcon from "~/components/ui/refresh-icon";
import * as Select from "~/components/ui/select";
import * as Sidebar from "~/components/ui/sidebar";
import * as Skeleton from "~/components/ui/skeleton";
import * as Switch from "~/components/ui/switch";
import * as Table from "~/components/ui/table";
import * as Toast from "~/components/ui/toast";
import * as ToggleGroup from "~/components/ui/toggle-group";
import * as WorkspaceBreadcrumb from "~/components/WorkspaceBreadcrumb";
import * as WorkspacePageContainer from "~/components/WorkspacePageContainer";
import * as WorkspacePageHeader from "~/components/WorkspacePageHeader";
import * as ComposerHandle from "~/composerHandleContext";
import * as Env from "~/env";
import * as CopyToClipboard from "~/hooks/useCopyToClipboard";
import * as ObserveResize from "~/lib/observeResize";
import * as Utils from "~/lib/utils";
import * as WorkspaceFocus from "~/lib/workspaceFocus";
import * as PreviewStateStore from "~/previewStateStore";
import * as RightPanelStore from "~/rightPanelStore";
import * as AtomRegistry from "~/rpc/atomRegistry";
import * as Preview from "~/state/preview";
import * as PrimaryEnvironment from "~/state/primaryEnvironment";
import * as AtomCommand from "~/state/use-atom-command";
import * as ThreadRoutes from "~/threadRoutes";

/**
 * The parts of the app that a built plugin uses instead of bringing its own: one React, one look and
 * the same open tabs. vite.plugin.config.ts reads this list; loaded when the first such plugin is.
 */
const KIT: Readonly<Record<string, object>> = {
  react: React,
  "react/compiler-runtime": ReactCompilerRuntime,
  "react/jsx-runtime": ReactJsx,
  "react-dom": ReactDom,
  "@tanstack/react-router": Router,
  zustand: Zustand,
  "~/approval/ApprovalForm": ApprovalForm,
  "~/approval/ApprovalMedia": ApprovalMedia,
  "~/approval/SplitHandle": SplitHandle,
  "~/assets/assetUrls": AssetUrls,
  "~/browser/browserRecording": BrowserRecording,
  "~/components/chat/ChatMarkdownMedia": ChatMarkdownMedia,
  "~/components/chat/ThreadDetailsControl": ThreadDetailsControl,
  "~/components/chat/ThreadDetailsSection": ThreadDetailsSection,
  "~/components/chat/timelineRowContext": TimelineRowContext,
  "~/components/chat/threadDetailsPanelStyles": ThreadDetailsStyles,
  "~/components/files/InlineAudioPreview": InlineAudioPreview,
  "~/components/PageEmptyState": PageEmptyState,
  "~/components/preview/openPreviewSession": OpenPreviewSession,
  "~/components/settings/SecretInput": SecretInput,
  "~/components/ui/badge": Badge,
  "~/components/ui/button": Button,
  "~/components/ui/dialog": Dialog,
  "~/components/ui/input": Input,
  "~/components/ui/menu": Menu,
  "~/components/ui/popover": Popover,
  "~/components/ui/refresh-icon": RefreshIcon,
  "~/components/ui/select": Select,
  "~/components/ui/sidebar": Sidebar,
  "~/components/ui/skeleton": Skeleton,
  "~/components/ui/switch": Switch,
  "~/components/ui/table": Table,
  "~/components/ui/toast": Toast,
  "~/components/ui/toggle-group": ToggleGroup,
  "~/components/WorkspaceBreadcrumb": WorkspaceBreadcrumb,
  "~/components/WorkspacePageContainer": WorkspacePageContainer,
  "~/components/WorkspacePageHeader": WorkspacePageHeader,
  "~/composerHandleContext": ComposerHandle,
  "~/env": Env,
  "~/hooks/useCopyToClipboard": CopyToClipboard,
  "~/lib/observeResize": ObserveResize,
  "~/lib/utils": Utils,
  "~/lib/workspaceFocus": WorkspaceFocus,
  "~/previewStateStore": PreviewStateStore,
  "~/rightPanelStore": RightPanelStore,
  "~/rpc/atomRegistry": AtomRegistry,
  "~/state/preview": Preview,
  "~/state/primaryEnvironment": PrimaryEnvironment,
  "~/state/use-atom-command": AtomCommand,
  "~/threadRoutes": ThreadRoutes,
};

declare global {
  // The one place where built plugins find the app's parts.
  var freefallKit: Readonly<Record<string, object>> | undefined;
}

export function giveKit(needs: readonly string[]) {
  const missing = needs.filter((name) => KIT[name] === undefined);
  if (missing.length > 0) {
    throw new Error(`It was made for another version of Freefall (missing: ${missing.join(", ")})`);
  }
  globalThis.freefallKit = KIT;
}
