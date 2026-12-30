import { useParams } from "@tanstack/react-router";

import { WorkspacePageHeader } from "~/components/WorkspacePageHeader";
import { isElectron } from "~/env";
import { SidebarInset } from "~/components/ui/sidebar";
import { PluginHost, PluginProblem } from "./PluginHost";
import { useRegistry } from "./runtime";

/** A page of a plugin, next to the sidebar. */
export function PluginPage() {
  const { plugin, page } = useParams({ from: "/_chat/plugin/$plugin/$page" });
  const view = useRegistry((state) => state.pages.find(({ key }) => key === `${plugin}/${page}`));
  if (view?.whole) return <PluginHost view={view} props={{}} />;
  return (
    <SidebarInset className="h-dvh min-h-0 overflow-hidden overscroll-y-none isolate">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <WorkspacePageHeader electron={isElectron} className="border-b">
          <h1 className="truncate text-sm font-medium">{view?.title ?? plugin}</h1>
        </WorkspacePageHeader>
        {view === undefined ? (
          <PluginProblem plugin={plugin} />
        ) : (
          <PluginHost view={view} props={{}} className="flex-1 overflow-y-auto" />
        )}
      </div>
    </SidebarInset>
  );
}
