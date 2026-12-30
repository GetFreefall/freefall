import { installMarketPlugin, type MarketPlugin, type Plugin, pluginStore } from "../pluginApi";

/** What the button on a card does. */
export type MarketState = "add" | "update" | "have" | "own";

/** "own": the owner has another plugin with this id, which the marketplace leaves alone. */
export function stateOf({ id }: { readonly id: string }, plugins: readonly Plugin[]): MarketState {
  const mine = plugins.find((plugin) => plugin.id === id);
  if (!mine) return "add";
  if (!mine.market) return "own";
  return mine.newer ? "update" : "have";
}

/** Every word has to be somewhere in what the card says. */
export function searchMarket(
  plugins: readonly MarketPlugin[],
  words: string,
): readonly MarketPlugin[] {
  const wanted = words.toLowerCase().split(/\s+/).filter(Boolean);
  return plugins.filter(({ name, description, maker }) => {
    const text = `${name} ${description} ${maker}`.toLowerCase();
    return wanted.every((word) => text.includes(word));
  });
}

/** Pictures are big, lines are small: about three screens of either. */
export const PAGE = { pictures: 12, table: 25 } as const;
export type MarketLook = keyof typeof PAGE;

/** One page of a list. A page that is not there any more, because the list got shorter, is the last one. */
export function pageOf<T>(list: readonly T[], wanted: number, size: number) {
  const pages = Math.max(1, Math.ceil(list.length / size));
  const page = Math.min(Math.max(1, wanted), pages);
  return { page, pages, shown: list.slice((page - 1) * size, page * size) };
}

/** The numbers below a list: the first, the last and those around this page. Null is a gap. */
export function numbersOf(page: number, pages: number): readonly (number | null)[] {
  const from = Math.max(2, Math.min(page - 1, pages - 4));
  const to = Math.min(pages - 1, Math.max(page + 1, 5));
  const middle = Array.from({ length: Math.max(0, to - from + 1) }, (_, at) => from + at);
  // A gap of one number is that number.
  const before = from === 3 ? [2] : from > 3 ? [null] : [];
  const after = to === pages - 2 ? [pages - 1] : to < pages - 2 ? [null] : [];
  return [1, ...before, ...middle, ...after, ...(pages > 1 ? [pages] : [])];
}

/** What somebody wants to know before a plugin comes on the computer. */
export function abilitiesOf({ can }: Pick<MarketPlugin, "can">): readonly string[] {
  const [first, ...more] = can.addresses;
  const where = first ? `: ${first}${more.length > 0 ? ` and ${more.length} more` : ""}` : "";
  return [
    ...(can.program ? ["Runs a program on this computer"] : []),
    ...(can.internet ? [`Uses the internet${where}`] : []),
    ...(can.agents ? ["Tells your agents how to use it"] : []),
  ];
}

/** The same in one word each, for a line of the table. */
export const shortAbilitiesOf = ({ can }: Pick<MarketPlugin, "can">): readonly string[] => [
  ...(can.program ? ["Program"] : []),
  ...(can.internet ? ["Internet"] : []),
  ...(can.agents ? ["Agents"] : []),
];

/** Brings it in, or its newer version. Answers whether it is on. */
export async function addFromMarket(id: string): Promise<boolean> {
  await installMarketPlugin(id);
  return pluginStore.getState().overview.on[id] === true;
}
