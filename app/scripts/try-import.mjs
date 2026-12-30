#!/usr/bin/env node
// On a Mac: while Freefall brings chats over it has to say so in a window, in front of the app that was in front.
// Usage: try-import.mjs <the program>
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

const [program] = process.argv.slice(2);
if (!program) throw new Error("Usage: try-import.mjs <the program>");
const PORT = 3988;
const home = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "freefall-import-"));
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const front = () => {
  const say = (...args) =>
    NodeChildProcess.spawnSync("/usr/bin/lsappinfo", args, { encoding: "utf8" }).stdout.trim();
  return say("info", "-only", "bundleid", say("front"));
};

/** Opens it as it opens itself: straight, not with "open". */
const start = (name, env) => {
  const at = NodePath.join(home, name);
  const child = NodeChildProcess.spawn(program, [], {
    env: {
      ...process.env,
      FREEFALL_HOME: at,
      FREEFALL_PROFILE: NodePath.join(home, `${name}-profile`),
      FREEFALL_PORT: String(PORT),
      ...env,
    },
    stdio: "ignore",
  });
  return { at, child, done: new Promise((resolve) => child.once("exit", resolve)) };
};
const answers = async () => {
  for (let left = 240; left > 0; left--) {
    try {
      const address = `http://127.0.0.1:${PORT}/.well-known/t3/environment`;
      if ((await fetch(address, { signal: AbortSignal.timeout(2_000) })).ok) return;
    } catch {
      // Not yet.
    }
    await wait(500);
  }
  throw new Error("It does not answer");
};
const stop = async ({ child, done }) => {
  child.kill();
  await Promise.race([done, wait(20_000)]);
};

// An empty one plays the app that the chats come from.
const other = start("other", { FREEFALL_FIRST_IMPORT: "nothing" });
await answers();
await stop(other);
NodeChildProcess.spawnSync("/usr/bin/open", ["-a", "TextEdit"]);
await wait(4_000);
console.log(`In front before: ${front()}`);

const app = start("home", {
  FREEFALL_T3_HOME: other.at,
  FREEFALL_FIRST_IMPORT: "everything",
});
const since = Date.now();
let seen;
void (async () => {
  while (seen === undefined && Date.now() - since < 60_000) {
    if (/local\.freefall\.app/.test(front())) seen = Date.now() - since;
    await wait(100);
  }
})();
await answers();
await wait(3_000);
await stop(app);
NodeChildProcess.spawnSync("/usr/bin/killall", ["TextEdit"]);

const log = NodePath.join(app.at, "userdata/logs/desktop.trace.ndjson");
const spans = NodeFS.readFileSync(log, "utf8")
  .split("\n")
  .filter(Boolean)
  .map((line) => JSON.parse(line));
const times = (name) =>
  spans
    .filter((span) => span.name === name)
    .map((span) => Number(BigInt(span.startTimeUnixNano) / 1_000_000n) - since);
const shown = times("ElectronWindow.reveal");
console.log(`Chats: ${times("desktop.freefallImport")} ms, windows shown: ${shown.join(", ")} ms`);
console.log(`In front: ${seen === undefined ? "never" : `after ${seen} ms`}`);
if (times("desktop.window.showSplash").length !== 1 || shown.length < 2) {
  throw new Error("There was no window while the chats were brought over");
}
if (seen === undefined) throw new Error("It never came in front");
process.exit(0);
