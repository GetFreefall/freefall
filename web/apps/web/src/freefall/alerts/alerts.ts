/* oxlint-disable t3code/no-untranslated-copy -- Freefall is ours alone and stays English */
import { createStore } from "zustand/vanilla";

import { isElectron } from "~/env";
import { askJson, postJson } from "../pluginApi";

interface Network {
  /** Who is signed in to Tailscale on the computer. */
  readonly account: string;
  /** False when somebody else runs the network, such as at work. */
  readonly mayAllow: boolean;
  /** Computers have names there; without them no safe address. */
  readonly names: boolean;
  /** A phone is signed in too. */
  readonly phone: boolean;
}
/** Where the safe address stands, see resources/freefall/tailscale.mjs in the app. */
export type SafeAddress =
  | { readonly kind: "off" | "checking" | "missing" }
  | { readonly kind: "stopped"; readonly canOpen: boolean }
  | ({ readonly kind: "allow"; readonly url: string } & Network)
  | { readonly kind: "preparing"; readonly address: string }
  | ({ readonly kind: "ready"; readonly address: string } & Network)
  | { readonly kind: "failed"; readonly problem: string };

export interface Alerts {
  readonly publicKey: string;
  readonly phones: readonly {
    readonly id: string;
    readonly name: string;
    readonly added: string;
  }[];
  readonly address: SafeAddress;
}

interface State {
  readonly alerts: Alerts | null;
  readonly settingUp: boolean;
}
export const alertsStore = createStore<State>(() => ({ alerts: null, settingUp: false }));
export const setUpPhone = (settingUp: boolean) => alertsStore.setState({ settingUp });

type Action = "open" | "tailscale" | "close" | "add" | "remove" | "test";
const accept = (alerts: Alerts) => {
  alertsStore.setState({ alerts });
  return alerts;
};
export const readAlerts = () => askJson<Alerts>("alerts").then(accept);
export const tellAlerts = (action: Action, body: object = {}) =>
  postJson<Alerts>(`alerts/${action}`, body).then(accept);

const LOOK_MS = 2_000;
/** Looks again and again while something shows it. */
export function followAlerts(): () => void {
  let left = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const look = async () => {
    if (document.visibilityState === "visible") await readAlerts().catch(() => undefined);
    if (!left) timer = setTimeout(() => void look(), LOOK_MS);
  };
  void look();
  return () => {
    left = true;
    clearTimeout(timer);
  };
}

const HERE_EVERY_MS = 45_000;
/** Tells that the owner is at the computer, so the phone stays quiet for a moment. */
export function tellHere(): () => void {
  let last = -Infinity;
  const listening = new AbortController();
  const used = () => {
    if (performance.now() - last < HERE_EVERY_MS) return;
    last = performance.now();
    postJson("alerts/here", {}).catch(() => undefined);
  };
  for (const name of ["pointerdown", "keydown", "wheel"] as const)
    window.addEventListener(name, used, {
      capture: true,
      passive: true,
      signal: listening.signal,
    });
  return () => listening.abort();
}

const IS_TOUCH = typeof window !== "undefined" && matchMedia("(pointer: coarse)").matches;
export const IS_PHONE = !isElectron && IS_TOUCH;
/** Not over a plain http address, and on an iPhone only from the icon on the home screen. */
export const CAN_ALERT =
  IS_PHONE &&
  window.isSecureContext &&
  "serviceWorker" in navigator &&
  "PushManager" in window &&
  "Notification" in window;

export function phoneName(agent: string): string {
  if (agent.includes("iPhone")) return "iPhone";
  // An iPad says it is a Mac, but no Mac has a touch screen.
  if (/iPad|Macintosh/.test(agent)) return "iPad";
  return agent.includes("Android") ? "Android phone" : "Phone";
}

const PHONE_KEY = "freefall:alerts";
/** This phone's place in the list, "no" after "Not now", or null when nobody asked yet. */
export const phoneChoice = () => localStorage.getItem(PHONE_KEY);
export const notNow = () => localStorage.setItem(PHONE_KEY, "no");

const base64url = (bytes: ArrayBuffer | null) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes ?? new ArrayBuffer(0))))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
/** The same as the app gives it, see alerts.mjs. */
const idOf = async (endpoint: string) =>
  base64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(endpoint)));

/** For freefall-alerts.js, which cannot read what the page remembers in localStorage. */
const rememberFor = async (id: string) =>
  (await caches.open("freefall-alerts")).put("/freefall-alerts-id", new Response(id));

const worker = async () => {
  await navigator.serviceWorker.register("/freefall-alerts.js");
  return navigator.serviceWorker.ready;
};
async function subscribe({ pushManager }: ServiceWorkerRegistration, publicKey: string) {
  const old = await pushManager.getSubscription();
  // Made for another Freefall, or for its keys of before.
  if (old && base64url(old.options.applicationServerKey) !== publicKey) await old.unsubscribe();
  return pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey });
}

async function add(registration: ServiceWorkerRegistration, publicKey: string) {
  const subscription = await subscribe(registration, publicKey);
  const was = phoneChoice();
  await tellAlerts("add", {
    subscription,
    name: phoneName(navigator.userAgent),
    // Its place in the list from before, which this takes over.
    ...(was === null || was === "no" ? {} : { was }),
  });
  const id = await idOf(subscription.endpoint);
  localStorage.setItem(PHONE_KEY, id);
  await rememberFor(id).catch(() => undefined);
}

/** Has to start with a tap: only then the phone asks whether alerts are allowed. */
export async function turnOnHere(): Promise<void> {
  const answer = await Notification.requestPermission();
  if (answer !== "granted") {
    throw new Error("Alerts are off for Freefall. Allow them in the settings of the phone.");
  }
  const [registration, { publicKey }] = await Promise.all([worker(), readAlerts()]);
  await add(registration, publicKey);
}

export async function turnOffHere(): Promise<void> {
  const registration = await navigator.serviceWorker.getRegistration("/");
  const subscription = await registration?.pushManager.getSubscription();
  if (subscription) {
    await tellAlerts("remove", { endpoint: subscription.endpoint });
    await subscription.unsubscribe();
  }
  notNow();
}

/**
 * At each start on a phone with alerts: its address for them can have changed. One that the owner
 * took off the list on the computer stays off.
 */
export async function keepPhone(): Promise<void> {
  const choice = phoneChoice();
  if (!CAN_ALERT || choice === null || choice === "no" || Notification.permission !== "granted") {
    return;
  }
  const [registration, { publicKey, phones }] = await Promise.all([worker(), readAlerts()]);
  const { endpoint } = await subscribe(registration, publicKey);
  const id = await idOf(endpoint);
  if (phones.some((phone) => phone.id === id)) return;
  if (id === choice) notNow();
  else await add(registration, publicKey);
}
