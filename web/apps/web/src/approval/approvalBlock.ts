/* oxlint-disable t3code/no-untranslated-copy -- the cards are ours alone and stay English */
/** The cards an agent writes itself: everything that is on one stands in the block, as JSON. */
export type MediaKind = "image" | "audio" | "video";
export type CardVerdict = "yes" | "no";

export interface CardMark {
  readonly key: string;
  readonly verdict: CardVerdict | null;
  readonly comment: string;
}

export interface CardItem {
  readonly key: string;
  readonly label: string;
  readonly text: string;
  readonly media: { readonly kind: MediaKind; readonly path: string } | null;
  /** The path of what it would replace. */
  readonly before: string | undefined;
}

export interface Card {
  readonly title: string;
  readonly what: string;
  readonly question: string;
  readonly items: readonly CardItem[];
}

const KINDS: readonly (readonly [MediaKind, RegExp])[] = [
  ["image", /\.(png|jpe?g|webp|gif|svg|avif|bmp)$/i],
  ["audio", /\.(mp3|wav|ogg|m4a|flac|aac|opus)$/i],
  ["video", /\.(mp4|webm|mov|m4v)$/i],
];
const MOST_ITEMS = 24;

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Null for a block with an id, which belongs to a plugin. Throws with what is wrong in the JSON. */
export function readCard(code: string): Card | null {
  if (!code.trim().startsWith("{")) return null;
  const raw: unknown = JSON.parse(code);
  if (!isObject(raw) || !Array.isArray(raw.items) || raw.items.length === 0) {
    throw new Error('it needs "items"');
  }
  const items = raw.items.slice(0, MOST_ITEMS).map((entry: unknown, index): CardItem => {
    const item = isObject(entry) ? entry : { label: entry };
    const path = text(item.file);
    const kind = KINDS.find(([, ending]) => ending.test(path))?.[0];
    if (path !== "" && kind === undefined) {
      throw new Error(`"${path}" is no picture, sound or video`);
    }
    const label = text(item.label) || (path.split(/[\\/]/).at(-1) ?? "");
    if (label === "") throw new Error(`item ${index + 1} needs a "label" or a "file"`);
    return {
      key: String(index + 1),
      label,
      text: text(item.text),
      media: kind === undefined ? null : { kind, path },
      before: text(item.before) || undefined,
    };
  });
  return {
    title: text(raw.title),
    what: text(raw.what) || "For you to judge",
    question: text(raw.question),
    items,
  };
}

/** What goes into the chat, for the agent to read. */
export function answerText(card: Card, marks: readonly CardMark[]): string {
  const lines = card.items.map((item) => {
    const mark = marks.find(({ key }) => key === item.key);
    const comment = mark?.comment.trim();
    return `- ${item.key}. ${item.label}: ${mark?.verdict ?? "not decided"}${comment ? `. ${comment}` : ""}`;
  });
  return `My answer on the card "${card.what}":\n${lines.join("\n")}`;
}

/** The same card in the same chat, wherever it is shown. Not for secrets: only tells cards apart. */
export function cardKey(threadId: string, code: string): string {
  let hash = 0xcbf29ce484222325n;
  for (const char of code.trim()) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(char.codePointAt(0) ?? 0)) * 0x100000001b3n);
  }
  return `${threadId}/${hash.toString(36)}`;
}
