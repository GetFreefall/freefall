import { describe, expect, it } from "vite-plus/test";

import type { MarketPlugin, Plugin } from "../pluginApi";
import { abilitiesOf, numbersOf, pageOf, searchMarket, shortAbilitiesOf, stateOf } from "./market";

const can = { program: false, agents: false, internet: false, addresses: [] };
const entry = (id: string, more: Partial<MarketPlugin> = {}): MarketPlugin => ({
  id,
  name: id,
  description: "",
  version: "1.0.0",
  maker: "somebody",
  updated: "",
  picture: null,
  can,
  ...more,
});
const mine = (id: string, more: Partial<Plugin>) => ({ id, ...more }) as Plugin;

describe("the marketplace", () => {
  it("knows what the button does", () => {
    const plugins = [
      mine("here", { market: true, newer: null }),
      mine("old", { market: true, newer: "2.0.0" }),
      mine("own", { market: false }),
    ];
    expect(["new", "here", "old", "own"].map((id) => stateOf({ id }, plugins))).toEqual([
      "add",
      "have",
      "update",
      "own",
    ]);
  });

  it("finds a plugin by any words on its card", () => {
    const all = [entry("Focus timer", { description: "Take a break" }), entry("Palette")];
    expect(searchMarket(all, " break  FOCUS").map(({ id }) => id)).toEqual(["Focus timer"]);
    expect(searchMarket(all, "")).toHaveLength(2);
    expect(searchMarket(all, "nothing")).toHaveLength(0);
  });

  it("says what a plugin can do before it is added", () => {
    expect(abilitiesOf({ can })).toEqual([]);
    expect(shortAbilitiesOf({ can: { ...can, internet: true, agents: true } })).toEqual([
      "Internet",
      "Agents",
    ]);
    expect(
      abilitiesOf({
        can: { program: true, agents: true, internet: true, addresses: ["a.com", "b.com"] },
      }),
    ).toEqual([
      "Runs a program on this computer",
      "Uses the internet: a.com and 1 more",
      "Tells your agents how to use it",
    ]);
  });

  it("cuts a long list in pages", () => {
    const all = Array.from({ length: 27 }, (_, at) => at);
    expect(pageOf(all, 1, 12)).toEqual({ page: 1, pages: 3, shown: all.slice(0, 12) });
    expect(pageOf(all, 3, 12)).toEqual({ page: 3, pages: 3, shown: [24, 25, 26] });
    // Somebody searched while they were on a page that is gone now.
    expect(pageOf([1, 2], 3, 12)).toEqual({ page: 1, pages: 1, shown: [1, 2] });
    expect(pageOf([], 1, 12)).toEqual({ page: 1, pages: 1, shown: [] });
  });

  it("shows the numbers that matter, and always about as many", () => {
    const line = (page: number, pages: number) =>
      numbersOf(page, pages)
        .map((number) => number ?? "-")
        .join(" ");
    expect(line(1, 1)).toBe("1");
    expect(line(2, 3)).toBe("1 2 3");
    expect(line(4, 7)).toBe("1 2 3 4 5 6 7");
    expect(line(1, 20)).toBe("1 2 3 4 5 - 20");
    expect(line(4, 20)).toBe("1 2 3 4 5 - 20");
    expect(line(10, 20)).toBe("1 - 9 10 11 - 20");
    expect(line(20, 20)).toBe("1 - 16 17 18 19 20");
    for (let pages = 1; pages <= 30; pages++) {
      for (let page = 1; page <= pages; page++) {
        const numbers = numbersOf(page, pages).filter((number) => number !== null);
        expect(numbers).toContain(page);
        expect(new Set(numbers).size).toBe(numbers.length);
        expect(numbers.toSorted((left, right) => left - right)).toEqual(numbers);
      }
    }
  });
});
