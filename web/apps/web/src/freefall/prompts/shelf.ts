/* oxlint-disable t3code/no-untranslated-copy -- Freefall is ours alone and stays English */
import { createStore } from "zustand/vanilla";

import { randomUUID } from "~/lib/utils";
import { askJson, storeForPlugin } from "../pluginApi";

export interface Prompt {
  readonly id: string;
  readonly title: string;
  readonly text: string;
}

/** On the shelf until the owner changes something, to show what it is for. */
const FIRST: readonly Prompt[] = [
  {
    id: "first-cause",
    title: "Find the cause first",
    text: "{What goes wrong}. Find out why before you change anything, and tell me the cause in one sentence. Then fix it and show me that it works.",
  },
  {
    id: "first-options",
    title: "Three ways to do it",
    text: "I want {what you want}. Give me three different ways to do it, say what each one costs me, and which one you would take. Do not build anything yet.",
  },
  {
    id: "first-check",
    title: "Check your own work",
    text: "Look at what you just made as if somebody else made it. Test it for real, fix what is wrong, and tell me only what I should know.",
  },
];

const PLUGIN = "prompts";
const MOST_PROMPTS = 200;

export const shelfStore = createStore<{ readonly prompts: readonly Prompt[] | null }>(() => ({
  prompts: null,
}));

export function readPrompts(raw: unknown): readonly Prompt[] {
  if (!Array.isArray(raw)) return FIRST;
  return raw.flatMap((entry: Partial<Prompt> | null) =>
    typeof entry?.id === "string" &&
    typeof entry.title === "string" &&
    typeof entry.text === "string"
      ? [{ id: entry.id, title: entry.title, text: entry.text }]
      : [],
  );
}

/** Again at every opening: the phone may have changed it. */
export async function loadShelf() {
  const data = await askJson<{ readonly list?: unknown }>(`data?id=${PLUGIN}`);
  shelfStore.setState({ prompts: readPrompts(data.list) });
}

let saving: Promise<unknown> = Promise.resolve();
/** One after another: two quick changes must not both start from the same list. */
function save(change: (prompts: readonly Prompt[]) => readonly Prompt[]): Promise<void> {
  const saved = saving.then(async () => {
    // Not on top of a list this window has not seen yet.
    await loadShelf();
    const prompts = change(shelfStore.getState().prompts ?? FIRST);
    await storeForPlugin(PLUGIN, "list", prompts);
    shelfStore.setState({ prompts });
  });
  saving = saved.catch(() => undefined);
  return saved;
}

export const savePrompt = (prompt: Omit<Prompt, "id"> & { readonly id?: string | undefined }) =>
  save((prompts) => {
    const saved = { id: prompt.id ?? randomUUID(), title: prompt.title, text: prompt.text };
    if (prompts.some(({ id }) => id === saved.id)) {
      return prompts.map((other) => (other.id === saved.id ? saved : other));
    }
    if (prompts.length >= MOST_PROMPTS) {
      throw new Error(`The shelf is full with ${MOST_PROMPTS} prompts. Delete one first.`);
    }
    return [saved, ...prompts];
  });
export const removePrompt = (id: string) =>
  save((prompts) => prompts.filter((prompt) => prompt.id !== id));

/** What somebody used comes to the top. */
export const promptUsed = (id: string) =>
  save((prompts) => {
    const used = prompts.find((prompt) => prompt.id === id);
    return used && prompts[0] !== used
      ? [used, ...prompts.filter((prompt) => prompt !== used)]
      : prompts;
  });

/** Words between braces. Not code such as `{ a: 1 }` or `${name}`. */
const BLANK = /(?<!\$)\{(\p{L}[\p{L}\p{N} '’_-]{0,39})\}/gu;

/** The blanks of a prompt, each one once. */
export const blanksOf = (text: string): readonly string[] => [
  ...new Set(Array.from(text.matchAll(BLANK), ([, name]) => name!)),
];

/** An empty blank stays as it is, so it can still be filled in in the message box. */
export const fillIn = (text: string, answers: Readonly<Record<string, string>>) =>
  text.replace(BLANK, (whole, name: string) => answers[name]?.trim() || whole);

/** The first words of a message, for a prompt that has no name yet. */
export function titleFor(text: string): string {
  const line = text.trim().split(/\r?\n/, 1)[0]!.replace(/\s+/g, " ");
  return line.length <= 42 ? line : `${line.slice(0, 42).replace(/\s+\S*$/, "")}…`;
}
