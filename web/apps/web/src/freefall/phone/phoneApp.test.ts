import { describe, expect, it } from "vite-plus/test";

import { fitScreen, phoneMove, phoneScreen } from "./phoneApp";

const PAGE = "notes/notes";

describe("phoneScreen", () => {
  it("knows the pages with the bar at the bottom", () => {
    expect(phoneScreen("/", PAGE)).toBe("chats");
    for (const path of ["/usage", "/settings", "/settings/", `/plugin/${PAGE}`])
      expect(phoneScreen(path, PAGE)).toBe("tab");
  });
  it("gives every other page a way back", () => {
    expect(phoneScreen("/settings/appearance", PAGE)).toBe("settings");
    expect(phoneScreen("/draft/a", PAGE)).toBe("new");
    for (const path of ["/env/chat", "/pull-requests", "/plugin/other/page"])
      expect(phoneScreen(path, PAGE)).toBe("page");
  });
});

describe("phoneMove", () => {
  it("slides a chat in over the list and out again", () => {
    expect(phoneMove("/", "/env/chat", PAGE)).toBe("phone-push");
    expect(phoneMove("/env/chat", "/", PAGE)).toBe("phone-pop");
  });
  it("stands still between tabs, between chats and inside the settings", () => {
    expect(phoneMove("/", "/usage", PAGE)).toBeNull();
    expect(phoneMove("/draft/a", "/env/chat", PAGE)).toBeNull();
    expect(phoneMove("/settings", "/settings/about", PAGE)).toBeNull();
  });
});

// Measured on an iPhone 17 Pro with iOS 26.2, opened from the home screen.
describe("fitScreen", () => {
  const view = (height: number, top = 0, scale = 1) => ({ height, top, scale });
  it("takes the whole window without a keyboard", () => {
    expect(fitScreen({ full: 812, tallest: 812, view: view(812) })).toEqual({
      height: 812,
      top: 0,
      typing: false,
    });
    // At the start the window is as high as the phone for a moment.
    expect(fitScreen({ full: 812, tallest: 874, view: view(812) }).height).toBe(812);
    expect(fitScreen({ full: 812, tallest: 812, view: null }).height).toBe(812);
  });
  it("stays in sight when the keyboard makes the window smaller and slides the page up", () => {
    expect(fitScreen({ full: 409, tallest: 812, view: view(409, 403) })).toEqual({
      height: 409,
      top: 403,
      typing: true,
    });
  });
  it("stays in sight when the keyboard lies over the page", () => {
    expect(fitScreen({ full: 874, tallest: 874, view: view(471, 141) })).toEqual({
      height: 471,
      top: 141,
      typing: true,
    });
  });
  it("does not take zooming in for a keyboard", () => {
    expect(fitScreen({ full: 812, tallest: 812, view: view(406, 50, 2) }).typing).toBe(false);
  });
});
