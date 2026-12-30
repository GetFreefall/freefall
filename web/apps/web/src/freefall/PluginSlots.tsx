import type { ScopedThreadRef } from "@t3tools/contracts";

import { PluginHost } from "./PluginHost";
import { useRegistry, type ViewProps } from "./runtime";

/** What plugins add to the card with details of a chat. */
export function PluginSections({ threadRef }: { readonly threadRef: ScopedThreadRef | null }) {
  return useRegistry((state) => state.sections).map((view) => (
    <PluginHost key={view.key} view={view} props={{ threadRef }} />
  ));
}

/** What plugins add above the page in the browser beside a chat. */
export function PluginBrowserBars(props: ViewProps) {
  return useRegistry((state) => state.browserBars).map((view) => (
    <PluginHost key={view.key} view={view} props={props} />
  ));
}
