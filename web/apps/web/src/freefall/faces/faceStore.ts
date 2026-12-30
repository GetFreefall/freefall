import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";

import { askJson, storeForPlugin } from "../pluginApi";
import { type Face, FACE_COLORS, FACE_SHAPES, faceOf } from "./facePainter";

const CACHE_KEY = "freefall:faces";
/** So many chats keep a face that somebody chose; the oldest go back to their first one. */
const MOST = 500;

type Choices = Readonly<Record<string, Face>>;

const isFace = (value: unknown): value is Face => {
  const face = value as Partial<Face> | null;
  return (
    typeof face === "object" &&
    FACE_SHAPES.includes(face?.shape ?? "") &&
    Number.isInteger(face?.color) &&
    FACE_COLORS[face!.color!] !== undefined
  );
};
const onlyFaces = (record: unknown): Choices =>
  Object.fromEntries(
    Object.entries((record ?? {}) as Record<string, unknown>).filter(
      (entry): entry is [string, Face] => isFace(entry[1]),
    ),
  );

function remembered(): Choices {
  try {
    return onlyFaces(JSON.parse(localStorage.getItem(CACHE_KEY) ?? "{}"));
  } catch {
    return {};
  }
}

const store = createStore<{ readonly choices: Choices; readonly choosing: Choosing | null }>(
  () => ({ choices: remembered(), choosing: null }),
);
const keep = (choices: Choices) => {
  store.setState({ choices });
  localStorage.setItem(CACHE_KEY, JSON.stringify(choices));
};

let asked = false;
/** Once per page: a face chosen on another device. */
export function loadFaces() {
  if (asked) return;
  asked = true;
  askJson<unknown>("data?id=faces").then(
    (data) => keep(onlyFaces(data)),
    () => {
      asked = false;
    },
  );
}

export const useFace = (threadId: string): Face =>
  useStore(store, ({ choices }) => choices[threadId]) ?? faceOf(threadId);

/** Null gives a chat its first face back. */
export async function chooseFace(threadId: string, face: Face | null) {
  const { [threadId]: _old, ...others } = store.getState().choices;
  keep(face ? { ...others, [threadId]: face } : others);
  await storeForPlugin("faces", threadId, face, MOST);
}

interface Choosing {
  readonly threadId: string;
  readonly title: string;
}
export const openFacePicker = (thread: { readonly id: string; readonly title?: string }) =>
  store.setState({ choosing: { threadId: thread.id, title: thread.title ?? "" } });
export const closeFacePicker = () => store.setState({ choosing: null });
export const useFacePicker = () => useStore(store, ({ choosing }) => choosing);
