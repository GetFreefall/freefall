// oxlint-disable effecttsgo/node-builtin-import -- reads the page the build starts from
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import { describe, expect, it } from "vite-plus/test";

import { freefallStart } from "../../vite/freefallStart.ts";
import { MIDNIGHT_ID } from "./midnight";

const page = NodeFS.readFileSync(NodePath.join(import.meta.dirname, "../../index.html"), "utf8");

describe("the start screen of Freefall", () => {
  const html = freefallStart(page);

  it("shows the F in place of the icon of T3 Code", () => {
    expect(html.match(/class="slab /g)).toHaveLength(3);
    expect(html).not.toContain(`<img id="boot-shell-logo"`);
    expect(html).not.toMatch(/(src="|url\(")[\w-]+\.webp/);
  });

  it("knows the colors of Midnight, also for who had T3 Chat", () => {
    expect(html).toContain(`"${MIDNIGHT_ID}": {"light":`);
    expect(html).toContain(`"t3-chat": "${MIDNIGHT_ID}"`);
  });

  it("stops the build when the page no longer fits", () => {
    expect(() => freefallStart(page.replaceAll("boot-shell-logo", "x"))).toThrow(/not found once/);
  });
});
