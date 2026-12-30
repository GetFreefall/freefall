#!/usr/bin/env node
// Switches a plugin off before an agent changes it: node .off.mjs <the plugin's id>
// There is no way to switch one on here: that is the owner's click, on the card in the chat.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

const id = process.argv[2] ?? "";
const say = (text, code) => {
  console.log(text);
  process.exit(code);
};
if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(id)) say("Usage: node .off.mjs <the plugin's id>", 2);

let host;
try {
  // Next to the folder of plugins this file is in.
  const file = NodePath.join(import.meta.dirname, "..", "plugin-host.json");
  host = JSON.parse(NodeFS.readFileSync(file, "utf8"));
} catch {
  say("Freefall is not open, so no plugin runs. Go on, in the plugin's own folder.", 0);
}
const ask = async (path, body) => {
  const response = await fetch(`http://127.0.0.1:${host.port}/api/${path}`, {
    headers: { "x-freefall-key": host.key },
    signal: AbortSignal.timeout(15_000),
    ...(body === undefined ? {} : { method: "POST", body: JSON.stringify(body) }),
  });
  const answer = await response.json();
  if (!response.ok) throw new Error(answer.error);
  return answer;
};
try {
  const { on, plugins } = await ask("plugins");
  const plugin = plugins.find((entry) => entry.id === id);
  if (!plugin) {
    say(`There is no plugin "${id}". There are: ${plugins.map((entry) => entry.id).join(", ")}`, 1);
  }
  const after = `Change it right in ${plugin.folder}. The owner switches it on again with its card.`;
  if (on[id] !== true) say(`"${plugin.name}" was off already. ${after}`, 0);
  await ask("switch", { id, on: false });
  say(`"${plugin.name}" is off now. ${after}`, 0);
} catch (error) {
  say(`Could not switch it off (${error.message}). Ask the owner to do it, and wait for that.`, 1);
}
