import { createStore } from "zustand/vanilla";

import { askJson, installPlugin, type Plugin, pluginStore, postJson } from "../pluginApi";
import type { MarketPlugin } from "../pluginApi";

/** What a plugin looks like just before it goes out, see resources/freefall/publish.mjs. */
export interface Ready {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly version: string;
  /** What the marketplace has of it now. */
  readonly update: { readonly version: string; readonly maker: string } | null;
  readonly pictures: readonly string[];
  readonly can: MarketPlugin["can"];
  readonly problems: readonly string[];
}
export interface Account {
  readonly login: string | null;
  readonly waiting: { readonly code: string; readonly address: string } | null;
  readonly problem: string | null;
  readonly canSignIn: boolean;
}
export interface Sent {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly address: string;
  readonly state: "waiting" | "fix" | "in" | "closed" | "unknown";
  /** What has to be fixed first. */
  readonly said: readonly string[];
  /** A person wrote something. */
  readonly answered: boolean;
}

interface PublishState {
  readonly open: boolean;
  /** The folder of the plugin that goes in, or null while the owner still chooses. */
  readonly folder: string | null;
  /** Goes up when something was sent, so the list under Browse looks again. */
  readonly round: number;
}
export const publishStore = createStore<PublishState>(() => ({
  open: false,
  folder: null,
  round: 0,
}));
export const openPublish = (folder: string | null = null) =>
  publishStore.setState({ open: true, folder });
export const closePublish = () => publishStore.setState({ open: false });

/** Only the owner's own ones: not from the marketplace, not broken, and not marked as private. */
export const canPublish = (plugin: Plugin) =>
  plugin.error === null && plugin.market !== true && plugin.private !== true;

const SEND_MS = 180_000;
const at = (path: string, folder: string) => `${path}?folder=${encodeURIComponent(folder)}`;
export const readReady = (folder: string) => askJson<Ready>(at("publish/look", folder));
export const readAccount = () => askJson<Account>("publish/account");
export const signIn = () => postJson<Account>("publish/sign-in", {});
export const signOut = () => postJson<Account>("publish/sign-out", {});
export const readSent = async () =>
  (await askJson<{ readonly sent: readonly Sent[] }>("publish/sent")).sent;
export const forgetSent = (id: string) => postJson("publish/forget", { id });
export const pictureAddress = (folder: string, name: string) =>
  `/plugin-api/${at("publish/picture", folder)}&name=${encodeURIComponent(name)}`;
export async function send(body: {
  readonly folder: string;
  readonly name: string;
  readonly description: string;
  readonly news: string;
  readonly picture: string;
}) {
  const sent = await postJson<{ readonly address: string }>("publish/send", body, SEND_MS);
  publishStore.setState((state) => ({ round: state.round + 1 }));
  return sent;
}

const WIDE = 1280;
const HIGH = 720;
/** The marketplace takes at most 1 MB, and this leaves a little room. */
const MOST_BYTES = 950_000;
/** So much may be cut off to fill the picture; with more, what matters could be gone. */
const MOST_CUT = 0.12;

/** Where a picture of any shape goes on one of 16:9. */
export function placeOn(width: number, height: number) {
  const fill = Math.max(WIDE / width, HIGH / height);
  const fit = Math.min(WIDE / width, HIGH / height);
  // A small one stays sharp: at most twice its size.
  const scale = 1 - fit / fill <= MOST_CUT ? fill : Math.min(fit, 2);
  const [wide, high] = [Math.round(width * scale), Math.round(height * scale)];
  return { x: (WIDE - wide) / 2, y: (HIGH - high) / 2, width: wide, height: high };
}

/** Makes any picture the size and weight the marketplace wants, as text to send. */
export async function pictureFor(source: Blob): Promise<string> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(source);
  } catch {
    throw new Error("This is not a picture Freefall can read. Use a PNG or JPEG");
  }
  const canvas = document.createElement("canvas");
  canvas.width = WIDE;
  canvas.height = HIGH;
  const pen = canvas.getContext("2d", { willReadFrequently: true });
  if (pen === null) throw new Error("The picture could not be made");
  // Around it comes the color of its own corner, so it does not look pasted on.
  pen.drawImage(bitmap, 0, 0, 1, 1, 0, 0, 1, 1);
  const [red, green, blue, seen = 0] = pen.getImageData(0, 0, 1, 1).data;
  pen.fillStyle = seen < 128 ? "#16161a" : `rgb(${red} ${green} ${blue})`;
  pen.fillRect(0, 0, WIDE, HIGH);
  pen.imageSmoothingQuality = "high";
  const { x, y, width, height } = placeOn(bitmap.width, bitmap.height);
  pen.drawImage(bitmap, x, y, width, height);
  bitmap.close();
  const small = (address: string) => (address.length * 3) / 4 < MOST_BYTES;
  const sharp = canvas.toDataURL("image/png");
  if (small(sharp)) return sharp;
  for (const quality of [0.92, 0.85, 0.75, 0.6]) {
    const address = canvas.toDataURL("image/jpeg", quality);
    if (small(address)) return address;
  }
  throw new Error("The picture is too big");
}

export async function pictureFrom(folder: string, name: string): Promise<string> {
  const response = await fetch(pictureAddress(folder, name));
  if (!response.ok) throw new Error("That picture is not there any more");
  return pictureFor(await response.blob());
}

interface Dropped {
  /** With the folders it is in. */
  readonly name: string;
  readonly file: File;
}
const MOST_FILES = 2_000;
const ofNobody = (name: string) => name.startsWith(".") || name === "node_modules";

async function filesIn(entry: FileSystemEntry, before = ""): Promise<Dropped[]> {
  const name = before + entry.name;
  if (entry.isFile) {
    const file = await new Promise<File>((resolve, reject) =>
      (entry as FileSystemFileEntry).file(resolve, reject),
    );
    return [{ name, file }];
  }
  const reader = (entry as FileSystemDirectoryEntry).createReader();
  const found: Dropped[] = [];
  for (;;) {
    // It gives them in parts, and an empty one at the end.
    const part = await new Promise<FileSystemEntry[]>((resolve, reject) =>
      reader.readEntries(resolve, reject),
    );
    if (part.length === 0) return found;
    for (const inside of part) {
      // The pictures an agent made come along: the window offers them.
      if (ofNobody(inside.name) && inside.name !== ".market") continue;
      found.push(...(await filesIn(inside, `${name}/`)));
      if (found.length > MOST_FILES) throw new Error("There are too many files in that folder");
    }
  }
}

/** Has to be called while the drop happens: a moment later the browser has forgotten the files. */
export function takeDrop(data: DataTransfer): () => Promise<Blob> {
  const entries = [...data.items].flatMap((item) => item.webkitGetAsEntry?.() ?? []);
  const files = [...data.files];
  return async () => {
    const [entry] = entries;
    if (entries.length === 1 && entry?.isDirectory) return zipOf(await filesIn(entry));
    const [file] = files;
    if (files.length === 1 && file && /\.zip$/i.test(file.name)) return file;
    throw new Error("Drop the folder of one plugin, or its .zip file");
  };
}

async function zipOf(files: readonly Dropped[]): Promise<Blob> {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  for (const { name, file } of files) zip.file(name, await file.arrayBuffer());
  return zip.generateAsync({ type: "blob", compression: "DEFLATE" });
}

/** Puts a plugin that was dropped in Freefall, switched as it was, and answers with its folder. */
export async function takeIn(file: Blob): Promise<string> {
  const id = await installPlugin(file);
  const plugin = pluginStore.getState().overview.plugins.find((entry) => entry.id === id);
  if (!plugin) throw new Error("The plugin is not there any more");
  return plugin.folder;
}
