import { describe, expect, it } from "vite-plus/test";

import { phoneMove, phoneScreen } from "./phoneApp";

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
