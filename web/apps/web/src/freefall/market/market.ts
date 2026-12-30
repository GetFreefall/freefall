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

/** Brings it in, or its newer version. Answers whether it is on. */
export async function addFromMarket(id: string): Promise<boolean> {
  await installMarketPlugin(id);
  return pluginStore.getState().overview.on[id] === true;
}
