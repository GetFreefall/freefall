#!/usr/bin/env node
// Lets a built Freefall update itself, the way a user does it: it finds a newer version, downloads it, quits, and
// the new one has to be in its place and answer. The "newer version" is the same build under a higher number.
// Usage: try-update.mjs <the program> <the folder with the files of the release>
import * as NodeChildProcess from "node:child_process";
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodeHttp from "node:http";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

const [program, release] = process.argv.slice(2);
if (!release) throw new Error("Usage: try-update.mjs <the program> <the folder with the release>");
// oxlint-disable-next-line t3code/no-global-process-runtime -- A script of its own, without Effect.
const PLATFORM = NodeOS.platform();
const NEWER = "99.0.0";
const PORT = 3988;
const FEED_PORT = 3989;
const PAGE_PORT = 3990;
// On Windows the installer opens the new one, without the environment of this test.
const AFTERWARDS = PLATFORM === "win32" ? [3873, PORT] : [PORT];
const home = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "freefall-update-"));
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const run = (command, ...args) =>
  NodeChildProcess.execFileSync(command, args, { stdio: ["ignore", "pipe", "inherit"] });

const until = async (what, ms, ask) => {
  const since = Date.now();
  let problem;
  while (Date.now() - since < ms) {
    try {
      const answer = await ask();
      if (answer !== undefined && answer !== false) {
        console.log(`${what}: after ${Math.round((Date.now() - since) / 1000)} s`);
        return answer;
      }
    } catch (error) {
      problem = error.cause?.message ?? error.message;
    }
    await wait(500);
  }
  throw new Error(`${what}: not after ${ms / 1000} s (${problem ?? "no answer"})`);
};

// 1. The files of the newer version.
// Linux has a file of its own for each kind of processor.
const FEED = {
  darwin: "latest-mac.yml",
  win32: "latest.yml",
  // oxlint-disable-next-line t3code/no-global-process-runtime -- A script of its own, without Effect.
  linux: NodeOS.arch() === "arm64" ? "latest-linux-arm64.yml" : "latest-linux.yml",
}[PLATFORM];
const ending = { darwin: ".zip", win32: ".exe", linux: ".AppImage" }[PLATFORM];
const built = NodeFS.readdirSync(release).find((name) => name.endsWith(ending));
if (!built) throw new Error(`No ${ending} in ${release}`);
const offered = NodePath.join(home, "offered");
NodeFS.mkdirSync(offered);
const file = NodePath.join(offered, built);
if (PLATFORM === "darwin") {
  run("/usr/bin/ditto", "-x", "-k", NodePath.join(release, built), NodePath.join(home, "newer"));
  const app = NodePath.join(home, "newer/Freefall.app");
  const plist = NodePath.join(app, "Contents/Info.plist");
  run("/usr/bin/plutil", "-replace", "CFBundleShortVersionString", "-string", NEWER, plist);
  run("/usr/bin/codesign", "--force", "--sign", "-", app);
  run("/usr/bin/ditto", "-c", "-k", "--keepParent", app, file);
} else NodeFS.copyFileSync(NodePath.join(release, built), file);
const hash = NodeCrypto.createHash("sha512").update(NodeFS.readFileSync(file)).digest("base64");
const size = NodeFS.statSync(file).size;
NodeFS.writeFileSync(
  NodePath.join(offered, FEED),
  `version: ${NEWER}\nfiles:\n  - url: ${built}\n    sha512: ${hash}\n    size: ${size}\npath: ${built}\nsha512: ${hash}\nreleaseDate: '2026-12-29T00:00:00.000Z'\n`,
);
const feed = NodeHttp.createServer((request, response) => {
  const name = NodePath.basename(new URL(request.url, "http://localhost").pathname);
  const path = NodePath.join(offered, name);
  if (!NodeFS.existsSync(path)) return response.writeHead(404).end();
  response.writeHead(200, { "content-length": NodeFS.statSync(path).size });
  NodeFS.createReadStream(path).pipe(response);
}).listen(FEED_PORT, "127.0.0.1");
feed.unref();

// 2. What shows that the old one is gone.
const macPlist = NodePath.resolve(program, "../../Info.plist");
const leftover = NodePath.join(NodePath.dirname(program), "of-the-old-version.txt");
const inode = NodeFS.statSync(program).ino;
if (PLATFORM === "win32") NodeFS.writeFileSync(leftover, "");
const isNew = () => {
  if (PLATFORM === "win32") return NodeFS.existsSync(program) && !NodeFS.existsSync(leftover);
  if (PLATFORM === "linux") return NodeFS.statSync(program).ino !== inode;
  return (
    String(
      run("/usr/bin/plutil", "-extract", "CFBundleShortVersionString", "raw", "-o", "-", macPlist),
    ).trim() === NEWER
  );
};

// 3. The user: opens it, looks for a newer version, downloads it and presses Install.
let said = "";
const child = NodeChildProcess.spawn(program, [`--remote-debugging-port=${PAGE_PORT}`], {
  env: {
    ...process.env,
    FREEFALL_HOME: NodePath.join(home, "home"),
    FREEFALL_PROFILE: NodePath.join(home, "profile"),
    FREEFALL_PORT: String(PORT),
    FREEFALL_FIRST_IMPORT: "nothing",
    T3CODE_DESKTOP_MOCK_UPDATES: "true",
    T3CODE_DESKTOP_MOCK_UPDATE_SERVER_PORT: String(FEED_PORT),
  },
  stdio: ["ignore", "pipe", "pipe"],
});
for (const stream of [child.stdout, child.stderr]) {
  stream.setEncoding("utf8").on("data", (text) => {
    said = (said + text).slice(-20_000);
  });
}
let ended = false;
child.on("exit", () => (ended = true));
const answers = async (port) =>
  (
    await fetch(`http://127.0.0.1:${port}/.well-known/t3/environment`, {
      signal: AbortSignal.timeout(3_000),
    })
  ).ok;

/** Runs a line in the page of the app. */
const inPage = async (expression) => {
  const targets = await (await fetch(`http://127.0.0.1:${PAGE_PORT}/json`)).json();
  for (const { type, webSocketDebuggerUrl } of targets) {
    if (type !== "page") continue;
    const socket = new WebSocket(webSocketDebuggerUrl);
    try {
      const result = await new Promise((resolve, reject) => {
        socket.addEventListener("error", () => reject(new Error("The page is gone")));
        socket.addEventListener("close", () => reject(new Error("The page is gone")));
        socket.addEventListener("message", ({ data }) => resolve(JSON.parse(data).result));
        socket.addEventListener("open", () =>
          socket.send(
            JSON.stringify({
              id: 1,
              method: "Runtime.evaluate",
              params: { expression, awaitPromise: true, returnByValue: true },
            }),
          ),
        );
      });
      if (result?.result?.value) return result.result.value;
    } finally {
      socket.close();
    }
  }
  return undefined;
};

try {
  await until("the app is open", 120_000, () => answers(PORT));
  const found = await until("it found the newer version", 60_000, async () => {
    const state = await inPage("window.desktopBridge?.checkForUpdate().then((r) => r.state)");
    if (state?.message) console.log(state.message);
    return ["available", "downloaded"].includes(state?.status) ? state : undefined;
  });
  if (found.availableVersion !== NEWER) throw new Error(`It found ${found.availableVersion}`);
  await until("it is downloaded", 120_000, async () => {
    const result = await inPage("window.desktopBridge.downloadUpdate()");
    return result?.state.status === "downloaded";
  });
  const pressed = Date.now();
  const refused = await inPage(
    "window.desktopBridge.installUpdate().then((r) => r.state.message)",
  ).catch(() => undefined);
  if (refused) throw new Error(refused);
  await until("the old one quit", 200_000, () => ended);
  await until("the new one is in its place", 180_000, isNew);
  await until("the new one is open", 120_000, async () => {
    for (const port of AFTERWARDS) if (await answers(port).catch(() => false)) return true;
    return false;
  });
  console.log(`Freefall updates itself, in ${Math.round((Date.now() - pressed) / 1000)} s.`);
} catch (error) {
  console.error(said);
  const logs = NodePath.join(home, "home/userdata/logs");
  if (NodeFS.existsSync(logs)) {
    for (const name of NodeFS.readdirSync(logs)) {
      const text = NodeFS.readFileSync(NodePath.join(logs, name), "utf8");
      const lines = text.split("\n").filter((line) => /updat/i.test(line));
      if (lines.length > 0)
        console.error(`== ${name}\n${lines.slice(-25).join("\n").slice(-6_000)}`);
    }
  }
  console.error(error.message);
  process.exitCode = 1;
}
if (PLATFORM === "win32")
  NodeChildProcess.spawnSync("taskkill", ["/im", "Freefall.exe", "/T", "/F"]);
else
  NodeChildProcess.spawnSync("pkill", [
    "-f",
    PLATFORM === "darwin" ? NodePath.dirname(program) : home,
  ]);
process.exit();
