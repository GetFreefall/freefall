import { describe, expect, it } from "vite-plus/test";

import type { Plugin } from "../pluginApi";
import { canPublish, placeOn } from "./publish";

describe("a plugin for the marketplace", () => {
  it("makes any picture fit without cutting off what matters", () => {
    // The same shape, and almost the same: it fills everything.
    expect(placeOn(1920, 1080)).toEqual({ x: 0, y: 0, width: 1280, height: 720 });
    expect(placeOn(1600, 1000)).toMatchObject({ x: 0, width: 1280, height: 800 });
    // A tall one, such as of a panel: all of it is there, in the middle.
    expect(placeOn(700, 1400)).toEqual({ x: 460, y: 0, width: 360, height: 720 });
    // A small one is not blown up until it is a blur.
    expect(placeOn(100, 100)).toEqual({ x: 540, y: 260, width: 200, height: 200 });
  });

  it("offers only what is the owner's to give", () => {
    const plugin = (more: Partial<Plugin>) => canPublish({ error: null, ...more } as Plugin);
    expect(plugin({})).toBe(true);
    expect(plugin({ market: true })).toBe(false);
    expect(plugin({ private: true })).toBe(false);
    expect(plugin({ error: "It has no plugin.json" })).toBe(false);
  });
});
