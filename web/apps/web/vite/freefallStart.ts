// oxlint-disable effecttsgo/node-builtin-import -- a build step reads plain files
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { MIDNIGHT_ID, MIDNIGHT_THEME } from "../src/freefall/midnight.ts";

const SPLASH = NodePath.join(import.meta.dirname, "../src/freefall/splash");
const SLABS = ["top", "middle", "low"] as const;

/** Drawn before any other file has come in, so the pictures stand in the page itself. */
const picture = (name: string) =>
  `data:image/webp;base64,${NodeFS.readFileSync(NodePath.join(SPLASH, `${name}.webp`)).toString("base64")}`;

const slab = (name: (typeof SLABS)[number]) =>
  `<img class="slab slab-${name}" alt="" src="${picture(name)}" />`;

const styles = () =>
  NodeFS.readFileSync(NodePath.join(SPLASH, "splash.css"), "utf8").replaceAll(
    "dots.webp",
    picture("dots"),
  );

const paletteOf = ({ canvas, chrome, text, accent }: (typeof MIDNIGHT_THEME)["colors"]) => ({
  background: canvas,
  foreground: text,
  accent,
  chrome,
});

function swap(html: string, from: string, to: string): string {
  if (html.split(from).length !== 2) throw new Error(`index.html changed, not found once: ${from}`);
  return html.replace(from, () => to);
}

/** Freefall's start screen: its own F, and the colors of its own theme before the app is there. */
export function freefallStart(html: string): string {
  const palettes = {
    light: paletteOf(MIDNIGHT_THEME.variants!.light!),
    dark: paletteOf(MIDNIGHT_THEME.colors),
  };
  const steps: readonly (readonly [string, string])[] = [
    [
      `const BUILT_IN_THEME_PALETTES = {`,
      `const BUILT_IN_THEME_PALETTES = {\n          "${MIDNIGHT_ID}": ${JSON.stringify(palettes)},`,
    ],
    [
      `"t3-chat-dark": "t3-chat",`,
      `"t3-chat-dark": "${MIDNIGHT_ID}",\n            "t3-chat": "${MIDNIGHT_ID}",`,
    ],
    [
      `<img id="boot-shell-logo" src="/apple-touch-icon.png" alt="T3 Code" />`,
      `<div id="boot-shell-logo" role="img" aria-label="Freefall">${SLABS.map(slab).join("")}</div>`,
    ],
    [
      `</style>`,
      `${styles()}\n    </style>\n    <link rel="stylesheet" href="/src/freefall/midnight.css" />\n    <link rel="stylesheet" href="/src/freefall/phone/phone.css" />`,
    ],
  ];
  return steps.reduce((page, [from, to]) => swap(page, from, to), html);
}
