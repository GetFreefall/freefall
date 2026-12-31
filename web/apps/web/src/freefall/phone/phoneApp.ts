import type { AnyRouter } from "@tanstack/react-router";

import { useMediaQuery } from "~/hooks/useMediaQuery";
import { registry, useRegistry } from "../runtime";
import { IS_PHONE_APP } from "./isPhoneApp";

const PHONE_WIDTH = "(max-width: 767px)";

/** False on a phone held sideways: that is wide enough for the list and the chat together. */
export function usePhoneApp(): boolean {
  return useMediaQuery(PHONE_WIDTH) && IS_PHONE_APP;
}

/**
 * `chats` is the list, `tab` another page with the bar at the bottom, `settings` a page of the
 * settings, which bring their own way back, `new` a chat that has not started, `page` all others.
 */
export type PhoneScreen = "chats" | "tab" | "settings" | "new" | "page";

export function phoneScreen(path: string, pluginTab: string | undefined): PhoneScreen {
  const pathname = path.replace(/\/+$/, "") || "/";
  if (pathname === "/") return "chats";
  if (pathname === "/usage" || pathname === "/settings") return "tab";
  if (pluginTab !== undefined && pathname === `/plugin/${pluginTab}`) return "tab";
  if (pathname.startsWith("/settings/")) return "settings";
  return pathname.startsWith("/draft/") ? "new" : "page";
}

/** The page of a plugin that has a place in the bar: the first one. */
export const usePluginTab = () => useRegistry((state) => state.pages[0]);

/** Which way the pages move: in from the right, back out to the right, or not at all. */
export function phoneMove(
  from: string,
  to: string,
  pluginTab: string | undefined,
): "phone-push" | "phone-pop" | null {
  const isTop = (path: string) => ["chats", "tab"].includes(phoneScreen(path, pluginTab));
  // The settings slide their own pages.
  if (from.startsWith("/settings") && to.startsWith("/settings")) return null;
  if (isTop(from) === isTop(to)) return null;
  return isTop(from) ? "phone-push" : "phone-pop";
}

type ViewTransitions = Exclude<NonNullable<AnyRouter["options"]["defaultViewTransition"]>, boolean>;

// Path by place in the history, so "back" knows whether there is one of ours to go back to.
const visited = new Map<number, string>();
// The phone draws a swipe from the edge itself; a second slide after it would look broken.
let swipedAt = 0;

export const phoneTransitions: ViewTransitions = {
  types: ({ fromLocation, toLocation }) => {
    if (!fromLocation || !window.matchMedia(PHONE_WIDTH).matches) return false;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
    if (performance.now() - swipedAt < 700) return false;
    const move = phoneMove(
      fromLocation.pathname,
      toLocation.pathname,
      registry.getState().pages[0]?.key,
    );
    return move === null ? false : [move];
  },
};

export const canSlidePages = () =>
  "startViewTransition" in document &&
  CSS.supports("selector(:active-view-transition-type(phone-push))");

export function phoneBack(router: AnyRouter) {
  const { __TSR_index: at } = router.state.location.state;
  if (visited.has(at - 1)) router.history.back();
  else void router.navigate({ to: "/", replace: true });
}

/** The tabs do not pile up behind each other: back from any of them is the list of chats. */
export function openPhoneTab(router: AnyRouter, href: string) {
  const { pathname, state } = router.state.location;
  if (pathname === href) return;
  if (href === "/" && visited.get(state.__TSR_index - 1) === "/") router.history.back();
  else void router.navigate({ href, replace: pathname !== "/" });
}

function swallow(event: Event) {
  event.preventDefault();
  event.stopPropagation();
}

const HOLD_MS = 450;
const HOLD_SLACK_PX = 10;

/**
 * Holding a finger on something opens its menu. An iPhone has no event for that; other phones
 * send `contextmenu` by themselves.
 */
function holdOpensMenu() {
  if (!("standalone" in navigator)) return;
  let hold: { readonly x: number; readonly y: number; readonly timer: number } | null = null;
  const stop = () => {
    if (hold) window.clearTimeout(hold.timer);
    hold = null;
  };
  document.addEventListener(
    "touchstart",
    (event) => {
      stop();
      const [touch] = event.touches;
      const { target } = event;
      if (event.touches.length !== 1 || !touch || !(target instanceof Element)) return;
      if (target.closest("[data-phone-chats], [data-chat-header]") === null) return;
      if (target.closest("input, textarea") !== null) return;
      const { clientX: x, clientY: y } = touch;
      const open = () => {
        hold = null;
        // The finger is still down: lifting it must not open what it was on, or close the menu.
        document.addEventListener("click", swallow, { capture: true });
        const free = (event: Event) => {
          if (event.cancelable) event.preventDefault();
          window.setTimeout(
            () => document.removeEventListener("click", swallow, { capture: true }),
            80,
          );
        };
        document.addEventListener("touchend", free, { once: true, capture: true, passive: false });
        document.addEventListener("touchcancel", free, { once: true, capture: true });
        target.dispatchEvent(
          new MouseEvent("contextmenu", {
            bubbles: true,
            cancelable: true,
            clientX: x,
            clientY: y,
            button: 2,
          }),
        );
      };
      hold = { x, y, timer: window.setTimeout(open, HOLD_MS) };
    },
    { passive: true, capture: true },
  );
  document.addEventListener(
    "touchmove",
    (event) => {
      const [touch] = event.touches;
      if (
        hold &&
        touch &&
        Math.hypot(touch.clientX - hold.x, touch.clientY - hold.y) > HOLD_SLACK_PX
      )
        stop();
    },
    { passive: true, capture: true },
  );
  document.addEventListener("touchend", stop, { capture: true });
  document.addEventListener("touchcancel", stop, { capture: true });
}

const SHEETS =
  "[data-context-menu], [data-slot='menu-popup'], [data-slot='popover-popup'], [data-slot='select-popup'], [data-slot='combobox-positioner']";

/** A tap next to an open menu closes it, and must not also press what is under the finger. */
function tapsOnlyCloseMenus() {
  let closing = false;
  document.addEventListener(
    "pointerdown",
    ({ target }) => {
      closing =
        document.querySelector(SHEETS) !== null &&
        target instanceof Element &&
        target.closest(SHEETS) === null;
    },
    { capture: true },
  );
  // On the body: what closes the menus listens on the document, before this.
  document.body.addEventListener(
    "click",
    (event) => {
      if (closing) swallow(event);
      closing = false;
    },
    { capture: true },
  );
}

const TYPED_IN =
  'textarea, [contenteditable="true"], input:not([type="checkbox"], [type="radio"], [type="range"], [type="color"], [type="file"], [type="button"], [type="submit"])';

/**
 * An iPhone slides the whole page up when the keyboard would cover the field that is tapped, and
 * the screen is empty until `followScreen` puts it back. A field that has the focus already is left
 * where it is. Not a moment earlier than this: the same press then puts the cursor at the finger.
 */
function keepStillForKeyboard() {
  document.addEventListener(
    "mousedown",
    ({ target }) => {
      const field = target instanceof Element ? target.closest<HTMLElement>(TYPED_IN) : null;
      if (field && field !== document.activeElement) field.focus({ preventScroll: true });
    },
    { capture: true },
  );
}

/** More than this is a keyboard, less is a bar of the phone. */
const KEYBOARD_PX = 120;

/**
 * Where the page goes and how high it is. `tallest` is the highest the window has been: newer
 * iPhones make the window itself smaller for the keyboard and also slide the page up, so next to
 * the window alone the keyboard would not show.
 */
export function fitScreen(now: {
  /** The height of the window, or of the phone where the page has all of it. */
  readonly full: number;
  readonly tallest: number;
  readonly view: { readonly height: number; readonly top: number; readonly scale: number } | null;
}): { readonly height: number; readonly top: number; readonly typing: boolean } {
  const { full, tallest, view } = now;
  if (view && view.scale < 1.05 && Math.max(full, tallest) - view.height > KEYBOARD_PX)
    return { height: Math.round(view.height), top: Math.round(view.top), typing: true };
  return { height: Math.round(full), top: 0, typing: false };
}

/**
 * An iPhone gives an app the whole screen, but versions differ in what they say its height is, and
 * in whether the keyboard lies over the page or makes it smaller.
 */
function followScreen() {
  const view = window.visualViewport;
  const root = document.documentElement;
  const probe = document.createElement("div");
  probe.style.cssText = "position:fixed;visibility:hidden;padding-top:env(safe-area-inset-top)";
  document.body.append(probe);
  let width = 0;
  let tallest = 0;
  let typingHeight = 0;
  const measure = () => {
    // Held the other way, the phone starts again.
    if (window.innerWidth !== width) tallest = 0;
    width = window.innerWidth;
    tallest = Math.max(tallest, window.innerHeight);
    const underClock = Number.parseFloat(getComputedStyle(probe).paddingTop) > 0;
    const upright = tallest > width;
    const { height, top, typing } = fitScreen({
      full:
        underClock && upright && "standalone" in navigator
          ? window.screen.height
          : window.innerHeight,
      tallest,
      view: view && { height: view.height, top: view.offsetTop, scale: view.scale },
    });
    root.style.setProperty("--phone-height", `${height}px`);
    root.style.setProperty("--phone-top", `${top}px`);
    root.toggleAttribute("data-phone-typing", typing);
    if (typing && window.scrollY > 0) window.scrollTo(0, 0);
    // Low on a long page, the field is now under the edge.
    if (typing && height !== typingHeight)
      requestAnimationFrame(() => {
        const field = document.activeElement;
        if (field?.matches(TYPED_IN)) field.scrollIntoView({ block: "nearest" });
      });
    typingHeight = typing ? height : 0;
  };
  measure();
  view?.addEventListener("resize", measure);
  view?.addEventListener("scroll", measure);
  window.addEventListener("resize", measure);
  window.addEventListener("orientationchange", measure);
}

export function startPhoneApp(router: AnyRouter) {
  document.documentElement.dataset.phoneApp = "";
  const record = () => {
    const { pathname, state } = router.state.location;
    for (const at of visited.keys()) if (at > state.__TSR_index) visited.delete(at);
    visited.set(state.__TSR_index, pathname);
  };
  router.subscribe("onResolved", record);
  window.addEventListener(
    "popstate",
    (event) => {
      if ((event as { hasUAVisualTransition?: boolean }).hasUAVisualTransition)
        swipedAt = performance.now();
    },
    { capture: true },
  );
  holdOpensMenu();
  tapsOnlyCloseMenus();
  keepStillForKeyboard();
  followScreen();
}
