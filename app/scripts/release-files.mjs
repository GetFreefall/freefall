#!/usr/bin/env node
// Every kind of processor is built on its own and says in latest….yml which files are its own. An installed
// Freefall on Windows or a Mac reads one such file for all of them and takes the one with its processor in the
// name, so this puts them together: latest.x64.yml and latest.arm64.yml become latest.yml. Then it looks whether
// everything that is named is there and whole. Usage: release-files.mjs <the folder with the release>
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

const [folder] = process.argv.slice(2);
if (!folder) throw new Error("Usage: release-files.mjs <the folder with the release>");
const at = (name) => NodePath.join(folder, name);
const read = (name) => NodeFS.readFileSync(at(name), "utf8");
/** The part of the file that lists the downloads: `files:` and the indented lines below it. */
const LIST = /^files:\n((?:[ \t]+.*\n)+)/m;

const parts = new Map();
for (const name of NodeFS.readdirSync(folder).toSorted().toReversed()) {
  const [, system, processor] = /^(latest(?:-mac)?)\.(x64|arm64)\.yml$/.exec(name) ?? [];
  if (system) parts.set(system, [...(parts.get(system) ?? []), { name, processor }]);
}
for (const [system, files] of parts) {
  if (files.length !== 2) throw new Error(`${system}.yml: only for ${files[0].processor}`);
  const [first, second] = files.map(({ name }) => read(name));
  const more = LIST.exec(second)?.[1];
  if (!LIST.test(first) || !more) throw new Error(`${system}.yml: no list of files`);
  const version = (text) => /^version: (.+)$/m.exec(text)?.[1];
  if (version(first) !== version(second)) throw new Error(`${system}.yml: two versions`);
  NodeFS.writeFileSync(
    at(`${system}.yml`),
    first.replace(LIST, (list) => list + more),
  );
  for (const { name } of files) NodeFS.rmSync(at(name));
}

const expected = {
  "latest.yml": ["x64.exe", "arm64.exe"],
  "latest-mac.yml": ["x64.zip", "arm64.zip"],
  "latest-linux.yml": ["x86_64.AppImage", "amd64.deb"],
  "latest-linux-arm64.yml": ["arm64.AppImage", "arm64.deb"],
};
for (const [name, endings] of Object.entries(expected)) {
  const list = LIST.exec(read(name))?.[1] ?? "";
  const files = list
    .split(/^\s*- /m)
    .slice(1)
    .map((entry) => ({
      url: /url: (.+)/.exec(entry)?.[1].trim(),
      sha512: /sha512: (.+)/.exec(entry)?.[1].trim(),
    }));
  for (const ending of endings) {
    if (!files.some(({ url }) => url?.endsWith(ending))) throw new Error(`${name}: no ${ending}`);
  }
  for (const { url, sha512 } of files) {
    const hash = NodeCrypto.createHash("sha512");
    hash.update(NodeFS.readFileSync(at(url)));
    if (hash.digest("base64") !== sha512) throw new Error(`${name}: ${url} is not whole`);
  }
  console.log(`${name}: ${files.map(({ url }) => url).join(", ")}`);
}
