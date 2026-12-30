// oxlint-disable effecttsgo/node-builtin-import -- a build step writes plain files
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite-plus";

import { missingStyles } from "./vite/pluginStyles";

/**
 * Builds a plugin of Freefall that is written like the app itself, from plugins/<name>.
 *   VITE_FREEFALL=1 FREEFALL_PLUGIN=<name> vp build --config vite.plugin.config.ts --outDir <folder>
 * What stands in src/freefall/kit.ts comes from the app; the rest is packed into the plugin.
 */
const name = process.env.FREEFALL_PLUGIN ?? "";
const source = NodePath.join(import.meta.dirname, "plugins", name);
const src = NodePath.join(import.meta.dirname, "src");

const kit = new Set(
  [
    ...NodeFS.readFileSync(NodePath.join(src, "freefall/kit.ts"), "utf8").matchAll(
      /^ {2}"?([^\s":]+)"?: [A-Z]\w+,$/gm,
    ),
  ].map(([, specifier]) => specifier!),
);
/** Parts of the app a plugin may bring itself: they keep nothing that has to be the same everywhere. */
const OWN = /^(classicIcons|classicIconArt|freefall\/mode)/;

function kitPlugin(): Plugin {
  const needs = new Set<string>();
  return {
    name: "freefall:kit",
    enforce: "pre",
    async resolveId(specifier, importer, options) {
      if (specifier.startsWith("\0")) return;
      if (kit.has(specifier)) return `\0kit:${specifier}.cjs`;
      if (!/^[.~]/.test(specifier) || importer === undefined) return;
      const found = await this.resolve(specifier, importer, { ...options, skipSelf: true });
      if (!found?.id.startsWith(src + NodePath.sep)) return found;
      const own = found.id.slice(src.length + 1).replace(/\.tsx?(\?.*)?$/, "");
      if (kit.has(`~/${own}`)) return `\0kit:~/${own}.cjs`;
      if (!OWN.test(own)) {
        this.error(`${importer} uses ~/${own}: add it to src/freefall/kit.ts, or to OWN here`);
      }
      return found;
    },
    load(id) {
      if (!id.startsWith("\0kit:")) return;
      const specifier = id.slice(5, -4);
      needs.add(specifier);
      return `module.exports = globalThis.freefallKit[${JSON.stringify(specifier)}];`;
    },
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: "main.js",
        source: [
          `export const needs = ${JSON.stringify([...needs].toSorted())};`,
          `export default async (app) => (await import("./plugin.js")).default(app);`,
          "",
        ].join("\n"),
      });
    },
  };
}

export default defineConfig(({ mode }) => ({
  root: import.meta.dirname,
  publicDir: false,
  plugins: [kitPlugin(), react({ compiler: true }), missingStyles({ src, source })],
  define: { "process.env.NODE_ENV": JSON.stringify(mode) },
  resolve: { tsconfigPaths: true },
  oxc: { target: ["chrome111", "edge111", "firefox114", "safari16.4", "ios16.4"] },
  build: {
    emptyOutDir: true,
    sourcemap: false,
    modulePreload: false,
    target: ["chrome111", "edge111", "firefox114", "safari16.4", "ios16.4"],
    rollupOptions: {
      input: { plugin: NodePath.join(source, "plugin.tsx") },
      preserveEntrySignatures: "strict",
      output: { entryFileNames: "[name].js", chunkFileNames: "parts/[name]-[hash].js" },
    },
  },
}));
