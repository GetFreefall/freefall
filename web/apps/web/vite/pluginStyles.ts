// oxlint-disable effecttsgo/node-builtin-import -- a build step reads plain files
import * as NodeFS from "node:fs";
import * as NodeModule from "node:module";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";

import type { Plugin } from "vite-plus";

interface DesignSystem {
  candidatesToCss(candidates: string[]): (string | null)[];
  getClassOrder(candidates: string[]): [string, bigint | null][];
}

const escapeClass = (name: string) =>
  name.replaceAll(/[^\w-]/g, (char) => `\\${char}`).replace(/^(-?)(\d)/, "$1\\3$2 ");

/**
 * The app's own stylesheet knows the classes of the plugins from when it was built. This writes
 * style.css with the classes that came after, so a newer plugin also looks right in an older app.
 */
export function missingStyles({
  src,
  source,
}: {
  readonly src: string;
  readonly source: string;
}): Plugin {
  return {
    name: "freefall:missing-styles",
    async generateBundle() {
      const root = NodePath.dirname(src);
      const assets = NodePath.join(root, "dist-freefall/assets");
      if (!NodeFS.existsSync(assets)) this.error("Build Freefall's frontend first");
      const app = NodeFS.readdirSync(assets)
        .filter((file) => file.endsWith(".css"))
        .map((file) => NodeFS.readFileSync(NodePath.join(assets, file), "utf8"))
        .join("\n");
      // These two come along with Tailwind's own plugin for Vite.
      const near = NodeModule.createRequire(
        NodeFS.realpathSync(NodePath.join(root, "node_modules/@tailwindcss/vite/package.json")),
      );
      const load = (name: string) => import(NodeURL.pathToFileURL(near.resolve(name)).href);
      const { __unstable__loadDesignSystem: loadDesign } = await load("@tailwindcss/node");
      const oxide = await load("@tailwindcss/oxide");
      const Scanner = oxide.Scanner ?? oxide.default.Scanner;
      const scanner = new Scanner({
        sources: [source].map((base) => ({
          base,
          pattern: "**/*.{ts,tsx}",
          negated: false,
        })),
      });
      const names: string[] = scanner.scan();
      const css = NodeFS.readFileSync(NodePath.join(src, "index.css"), "utf8");
      const design: DesignSystem = await loadDesign(css, { base: src });
      const missing = design.candidatesToCss(names).flatMap((rule, index) => {
        const name = names[index]!;
        return rule !== null && !app.includes(`.${escapeClass(name)}`) ? [{ name, rule }] : [];
      });
      const order = new Map(design.getClassOrder(missing.map(({ name }) => name)));
      missing.sort((a, b) => Number((order.get(a.name) ?? 0n) - (order.get(b.name) ?? 0n)));
      if (missing.length > 0) this.info(`Not in the app: ${missing.map((m) => m.name).join(" ")}`);
      this.emitFile({
        type: "asset",
        fileName: "style.css",
        source: `@layer utilities {\n${missing.map(({ rule }) => rule).join("\n")}\n}\n`,
      });
    },
  };
}
