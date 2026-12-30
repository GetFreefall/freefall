#!/usr/bin/env node
// Opens a built Freefall with an empty home of its own, and waits until everything in it answers:
// the server, the page it gives, and the plugin program. Usage: try-app.mjs <the program>
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

const [program] = process.argv.slice(2);
if (!program) throw new Error("Usage: try-app.mjs <the program>");
// oxlint-disable-next-line t3code/no-global-process-runtime -- A script of its own, without Effect.
const PLATFORM = NodeOS.platform();
const PORT = 3988;
const WAIT_MS = 120_000;
const home = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "freefall-try-"));
const child = NodeChildProcess.spawn(program, PLATFORM === "linux" ? ["--no-sandbox"] : [], {
  env: {
    ...process.env,
    FREEFALL_HOME: NodePath.join(home, "home"),
    FREEFALL_PROFILE: NodePath.join(home, "profile"),
    FREEFALL_PORT: String(PORT),
    FREEFALL_FIRST_IMPORT: "nothing",
  },
  stdio: ["ignore", "pipe", "pipe"],
});
let said = "";
for (const stream of [child.stdout, child.stderr]) {
  stream.setEncoding("utf8").on("data", (text) => {
    said = (said + text).slice(-20_000);
  });
}
let ended;
child.on("error", (error) => (ended = error.message));
child.on("exit", (code, signal) => (ended = `it stopped by itself (${signal ?? code})`));

const get = async (url, headers) => {
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(5_000) });
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response.text();
};
const parts = {
  server: () => get(`http://127.0.0.1:${PORT}/.well-known/t3/environment`),
  async page() {
    const html = await get(`http://127.0.0.1:${PORT}/`);
    if (!/<title>[^<]*Freefall/.test(html)) throw new Error("the page is not Freefall's");
  },
  async plugins() {
    const file = NodePath.join(home, "home", "plugin-host.json");
    const { port, key } = JSON.parse(NodeFS.readFileSync(file, "utf8"));
    await get(`http://127.0.0.1:${port}/api/plugins`, { "x-freefall-key": key });
  },
};
const since = Date.now();
const problems = new Map(Object.keys(parts).map((name) => [name, "not asked yet"]));
while (problems.size > 0 && ended === undefined && Date.now() - since < WAIT_MS) {
  for (const name of problems.keys()) {
    try {
      await parts[name]();
      problems.delete(name);
      console.log(`${name}: answers after ${Math.round((Date.now() - since) / 1000)} s`);
    } catch (error) {
      problems.set(name, error.cause?.message ?? error.message);
    }
  }
  await new Promise((resolve) => setTimeout(resolve, 1_000));
}
if (ended === undefined) {
  if (PLATFORM === "win32") {
    NodeChildProcess.spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"]);
  } else child.kill();
}
if (problems.size > 0) {
  console.error(said);
  for (const [name, problem] of problems) console.error(`${name}: ${problem}`);
  if (ended !== undefined) console.error(`The app: ${ended}`);
  process.exit(1);
}
console.log("Freefall runs.");
process.exit(0);
