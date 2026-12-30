/* oxlint-disable t3code/no-untranslated-copy -- Freefall is ours alone and stays English */
import { Component as ReactComponent, type ReactNode, useEffect, useRef } from "react";

import { Skeleton } from "~/components/ui/skeleton";
import { cn } from "~/lib/utils";
import { keepPluginInUse } from "./pluginApi";
import {
  pluginFailed,
  type PluginView,
  type Render,
  type RenderInfo,
  useRegistry,
  type ViewProps,
  wakePlugin,
} from "./runtime";

/** A mistake in a plugin stays in its own corner of the app. */
class PluginBoundary extends ReactComponent<
  { readonly view: PluginView; readonly children: ReactNode },
  { readonly failed: PluginView | null }
> {
  override state: { readonly failed: PluginView | null } = { failed: null };
  override componentDidCatch(error: unknown) {
    this.setState({ failed: this.props.view });
    pluginFailed(this.props.view.plugin, error);
  }
  static getDerivedStateFromError() {
    return {};
  }
  override render() {
    return this.state.failed === this.props.view ? (
      <PluginProblem plugin={this.props.view.plugin} />
    ) : (
      this.props.children
    );
  }
}

/** Something of a plugin: its component, the element it fills, or a moment of nothing while it loads. */
export function PluginHost({
  view,
  props,
  className,
}: {
  readonly view: PluginView;
  readonly props: ViewProps;
  readonly className?: string;
}) {
  const { plugin, component: Component, render } = view;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- tells the program outside of the page that this is open
  useEffect(() => keepPluginInUse(plugin), [plugin]);
  const asleep = !Component && !render;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- its code loads because it is on the screen
  useEffect(() => {
    if (asleep) void wakePlugin(plugin);
  }, [asleep, plugin]);
  const awake = useRegistry((state) => state.loaded[plugin] !== undefined);
  const failed = useRegistry((state) => state.errors[plugin] !== undefined);
  if (asleep) {
    return awake || failed ? (
      <PluginProblem plugin={plugin} />
    ) : (
      <Skeleton className={cn("min-h-16 w-full", className)} />
    );
  }
  if (Component) {
    return (
      // A plugin that loads again gets a fresh chance.
      <PluginBoundary key={view.key} view={view}>
        <Component {...props} />
      </PluginBoundary>
    );
  }
  const { threadRef, text } = props;
  return render ? (
    <Filled
      plugin={plugin}
      render={render}
      info={{ thread: threadRef?.threadId ?? null, ...(text === undefined ? {} : { text }) }}
      className={className}
    />
  ) : null;
}

/** An empty element that a plugin fills. */
function Filled({
  plugin,
  render,
  info,
  className,
}: {
  readonly plugin: string;
  readonly render: Render;
  readonly info: RenderInfo;
  readonly className?: string | undefined;
}) {
  const host = useRef<HTMLDivElement>(null);
  const { thread, text } = info;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a plugin fills its element with its own code
  useEffect(() => {
    // Its own element each time, so what a slow render still adds ends up nowhere.
    const element = document.createElement("div");
    element.className = "flex min-h-0 min-w-0 flex-1 flex-col";
    host.current?.append(element);
    let gone = false;
    let cleanup: (() => void) | void;
    const clean = () => {
      try {
        cleanup?.();
      } catch (error) {
        pluginFailed(plugin, error);
      }
    };
    void (async () => {
      try {
        cleanup = await render(element, {
          thread,
          ...(text === undefined ? {} : { text }),
        });
        if (gone) clean();
      } catch (error) {
        element.remove();
        pluginFailed(plugin, error);
      }
    })();
    return () => {
      gone = true;
      clean();
      element.remove();
    };
  }, [plugin, render, thread, text]);
  return <div ref={host} className={cn("flex min-h-0 min-w-0 flex-col", className)} />;
}

/** The plugin's own drawing, or a piece of a puzzle. The text comes from a plugin the owner switched on. */
export function PluginIcon({
  svg,
  className,
}: {
  readonly svg: string;
  readonly className?: string | undefined;
}) {
  return (
    <span
      aria-hidden
      className={cn("inline-flex shrink-0 *:size-full", className)}
      dangerouslySetInnerHTML={{ __html: svg || PUZZLE }}
    />
  );
}
const PUZZLE = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h4a2.5 2.5 0 1 1 5 0h4v4a2.5 2.5 0 1 1 0 5v4H4z"/></svg>`;

/** Why nothing shows, in the place where it should have been. */
export function PluginProblem({ plugin }: { readonly plugin: string }) {
  const error = useRegistry((state) => state.errors[plugin]);
  return (
    <p className="m-auto max-w-xs px-6 text-center text-sm text-muted-foreground">
      {error === undefined
        ? "This plugin is off, or does not have this any more."
        : `This plugin stopped: ${error}`}
    </p>
  );
}
