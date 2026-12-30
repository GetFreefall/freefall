import type { ScopedThreadRef } from "@t3tools/contracts";
import type { ComponentType } from "react";

import { IS_FREEFALL } from "./mode";
import { PluginHost, PluginIcon, PluginProblem } from "./PluginHost";
import { useRegistry } from "./runtime";

export function PluginPanelIcon({
  panel,
  className,
}: {
  readonly panel: string;
  readonly className?: string;
}) {
  const svg = useRegistry((state) => state.panels.find(({ key }) => key === panel)?.icon);
  return <PluginIcon svg={svg ?? ""} className={className} />;
}

export interface PluginAction {
  readonly label: string;
  readonly icon: ComponentType<{ className?: string }>;
  readonly shortcut: string;
  readonly available: boolean;
  readonly disabledReason: string;
  readonly onClick: () => void;
}

const iconOf = (panel: string): PluginAction["icon"] =>
  function ActionIcon({ className = "size-4" }) {
    return <PluginPanelIcon panel={panel} className={className} />;
  };
const icons = new Map<string, PluginAction["icon"]>();
const knownIcon = (panel: string) => {
  const icon = icons.get(panel) ?? iconOf(panel);
  icons.set(panel, icon);
  return icon;
};

/** What follows Browser, Terminal, Files and the others in the side panel's + menu. */
export function usePluginActions(
  open: ((panel: string, title: string) => void) | undefined,
): readonly PluginAction[] {
  const panels = useRegistry((state) => state.panels);
  if (!IS_FREEFALL || !open) return [];
  return panels.map((panel) => ({
    label: panel.title,
    icon: knownIcon(panel.key),
    shortcut: "",
    available: true,
    disabledReason: "",
    onClick: () => open(panel.key, panel.title),
  }));
}

export function PluginSurface({
  panel,
  threadRef,
}: {
  readonly panel: string;
  readonly threadRef: ScopedThreadRef;
}) {
  const view = useRegistry((state) => state.panels.find(({ key }) => key === panel));
  if (view === undefined) return <PluginProblem plugin={panel.split("/")[0] ?? ""} />;
  return <PluginHost view={view} props={{ threadRef }} className="flex-1 overflow-y-auto" />;
}
