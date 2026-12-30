import { describe, expect, it } from "vite-plus/test";

import type { MarketPlugin, Plugin } from "../pluginApi";
import { abilitiesOf, searchMarket, stateOf } from "./market";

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
});
