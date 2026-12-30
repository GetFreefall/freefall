#!/usr/bin/env node
// Freefall's plugins: finds them, remembers what is switched on, serves their files to the page, and
// keeps their background programs running. The desktop app starts it and it stops with the app.
// Usage: host.mjs <home, ~/.freefall> [--t3 ~/.t3] [--port 4179]
import * as NodeChildProcess from "node:child_process";
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodeHttp from "node:http";
import * as NodeNet from "node:net";
import * as NodePath from "node:path";
import * as NodeUtil from "node:util";

import { makeAlerts } from "./alerts.mjs";
import { agentsText } from "./forAgents.mjs";
import { listChats } from "./import.mjs";
import { readManifest } from "./manifest.mjs";
import { makeMarket } from "./market.mjs";
import { makePublish } from "./publish.mjs";
import { lookAtShare, packPlugin } from "./share.mjs";
import { allowToRun, move, readLoads, startOf, stopTree, typedFolder } from "./system.mjs";
import { readZip } from "./zip.mjs";

const { values: options, positionals } = NodeUtil.parseArgs({
  allowPositionals: true,
  options: { port: { type: "string", default: "4179" }, t3: { type: "string" } },
});
if (!positionals[0]) {
  console.error("Usage: host.mjs <folder> [--t3 folder] [--port 4179]");
  process.exit(2);
}
const HOME = NodePath.resolve(positionals[0]);
const PLUGINS = NodePath.join(HOME, "plugins");
const LOGS = NodePath.join(HOME, "plugin-logs");
const STATE = NodePath.join(HOME, "plugins.json");
const STORAGE = NodePath.join(HOME, "plugin-data");
const RESOURCES = import.meta.dirname;
// Whoever knows this may switch on plugins, and a plugin can run programs. Only the app and the
// web version read it from a file no other user can open; a website that finds the port cannot.
const KEY = NodeCrypto.randomBytes(24).toString("hex");
const ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
const MAX_BODY = 1_000_000;
const MAX_PLUGIN_FILE = 200_000_000;
/** A picture of 1 MB, written as text. */
const MAX_PUBLISH = 3_000_000;
/** How long a page waits for news before it asks again. */
const NEWS_MS = 25_000;
/** A program with "when": "used" stops after nobody looked at its plugin for this long. */
const UNUSED_MS = 5 * 60_000;
/** How often to see if a program that somebody else started is still there. */
const ELSEWHERE_MS = 10_000;
const TYPES = {
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".html": "text/html; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".wav": "audio/wav",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".wasm": "application/wasm",
};

function writeWhole(file, text, mode = 0o600) {
  const next = `${file}.${process.pid}.tmp`;
  NodeFS.writeFileSync(next, text, { mode });
  move(next, file);
}

function readState() {
  let raw = {};
  try {
    raw = JSON.parse(NodeFS.readFileSync(STATE, "utf8"));
  } catch (error) {
    // A file with a typing mistake must not be overwritten with "everything off".
    if (error.code !== "ENOENT") {
      NodeFS.copyFileSync(STATE, `${STATE}.broken`);
      console.error(`Could not read ${STATE}, kept a copy: ${error.message}`);
    }
  }
  const object = (value) =>
    value && typeof value === "object" && !Array.isArray(value) ? value : {};
  return {
    on: object(raw.on),
    settings: object(raw.settings),
    folders: Array.isArray(raw.folders)
      ? raw.folders.filter((entry) => typeof entry === "string")
      : [],
    /** Plugins from the marketplace, with the version that came from there. */
    market: object(raw.market),
  };
}

let state;
const saveState = () => writeWhole(STATE, `${JSON.stringify(state, null, 2)}\n`);

/** Changes when any file of the plugin does, so the page knows to load it again. */
function fingerprint(folder) {
  const hash = NodeCrypto.createHash("sha1");
  let seen = 0;
  const walk = (directory) => {
    for (const entry of NodeFS.readdirSync(directory, { withFileTypes: true })) {
      if (entry.name.startsWith(".") || entry.name === "node_modules" || ++seen > 2000) continue;
      const path = NodePath.join(directory, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.isFile()) {
        const { size, mtimeMs } = NodeFS.statSync(path);
        hash.update(`${path}:${size}:${mtimeMs}\n`);
      }
    }
  };
  walk(folder);
  return hash.digest("hex").slice(0, 12);
}

/** Every plugin by id. A broken one stays in the list, with the reason. */
function readPlugins() {
  const own = NodeFS.readdirSync(PLUGINS, { withFileTypes: true })
    .filter(
      (entry) => !entry.name.startsWith(".") && (entry.isDirectory() || entry.isSymbolicLink()),
    )
    .map((entry) => ({ folder: NodePath.join(PLUGINS, entry.name), linked: false }));
  const linked = state.folders.map((folder) => ({ folder, linked: true }));
  const found = new Map();
  for (const place of [...own, ...linked]) {
    if (!place.linked && !NodeFS.existsSync(NodePath.join(place.folder, "plugin.json"))) continue;
    let plugin;
    try {
      const manifest = readManifest(place.folder);
      plugin = { ...manifest, hash: fingerprint(place.folder), error: null };
      if (found.has(plugin.id)) throw new Error(`another plugin already has the id "${plugin.id}"`);
      if (!place.linked && Object.hasOwn(state.market, plugin.id)) {
        const reason = market.blocked(plugin.id, plugin.version);
        if (reason !== null) plugin.error = `Switched off by the marketplace: ${reason}`;
      }
    } catch (error) {
      const name = NodePath.basename(place.folder);
      plugin = {
        id: `broken:${place.folder}`,
        name: plugin?.name ?? name,
        description: "",
        version: "",
        agents: "",
        beta: false,
        private: false,
        startup: false,
        shows: null,
        main: null,
        style: null,
        settings: [],
        services: [],
        notes: [],
        hash: "",
        error: error.code === "ENOENT" ? "It has no plugin.json" : error.message,
      };
    }
    found.set(plugin.id, { ...plugin, ...place });
  }
  return found;
}

let known = null;
/** Read once, and again only after something in one of the folders changed. */
const findPlugins = () => (known ??= readPlugins());

const watchers = new Map();
let settling;
/** A save is often several changes, and an editor or a build makes hundreds. */
function filesChanged() {
  clearTimeout(settling);
  settling = setTimeout(() => {
    known = null;
    void look();
  }, 200);
}
const ofNobody = (name) => /(^|[\\/])(node_modules|\.[^\\/]*)([\\/]|$)/.test(name);
/** The system tells us about changes, so plugins that lie still cost nothing. */
function watchFolders() {
  const wanted = new Set([PLUGINS, ...state.folders]);
  for (const [folder, watcher] of watchers) {
    if (wanted.has(folder)) continue;
    watcher.close();
    watchers.delete(folder);
  }
  for (const folder of wanted) {
    if (watchers.has(folder)) continue;
    try {
      const watcher = NodeFS.watch(folder, { recursive: true }, (_event, name) => {
        if (name === null || !ofNobody(String(name))) filesChanged();
      });
      const lost = () => {
        watcher.close();
        if (watchers.get(folder) === watcher) watchers.delete(folder);
      };
      watcher.on("error", lost);
      watchers.set(folder, watcher);
    } catch {
      // The folder is not there now, such as on a disk that is out. The slow round tries again.
    }
  }
}

const isFromMarket = (plugin) => !plugin.linked && Object.hasOwn(state.market, plugin.id);
const isOn = (plugin) => plugin.error === null && state.on[plugin.id] === true;

/** By "plugin/name". */
const running = new Map();
const WAITS = [1_000, 2_000, 5_000, 15_000, 60_000];
const keyOf = (plugin, service) => `${plugin.id}/${service.name}`;

const portTaken = (port) =>
  new Promise((resolve) => {
    const socket = NodeNet.connect({ port, host: "127.0.0.1" });
    const done = (taken) => {
      socket.destroy();
      resolve(taken);
    };
    socket.setTimeout(700, () => done(false));
    socket.on("connect", () => done(true)).on("error", () => done(false));
  });

function start(key, service) {
  const entry = running.get(key);
  const log = NodePath.join(LOGS, `${key.replaceAll(/[^\w-]+/g, "-")}.log`);
  const out = NodeFS.openSync(log, "w", 0o600);
  // Only a program of the plugin itself: the rest of the computer is not ours to change.
  const own = NodePath.resolve(service.cwd, service.command[0]);
  if (service.command[0].includes("/") && own.startsWith(service.folder + NodePath.sep))
    allowToRun(own);
  const {
    file,
    args,
    options: how,
  } = startOf(service.command, {
    cwd: service.cwd,
    env: { ...process.env, ...service.env },
    keep: service.keep,
  });
  const child = NodeChildProcess.spawn(file, args, { ...how, stdio: ["ignore", out, out] });
  NodeFS.closeSync(out);
  Object.assign(entry, { child, log, since: Date.now(), status: "running", problem: null });
  const ended = (problem) => {
    if (entry.child !== child) return;
    // One that ran for a while and then fell over starts again at once.
    entry.tries = Date.now() - entry.since > 60_000 ? 0 : entry.tries + 1;
    const wait = WAITS[Math.min(entry.tries, WAITS.length - 1)];
    Object.assign(entry, { child: null, status: "stopped", problem, next: Date.now() + wait });
    void look();
  };
  child.on("error", (error) => ended(error.message));
  child.on("exit", (code, signal) => ended(`It stopped (${signal ?? `code ${code}`})`));
}

function stop(entry) {
  const { child } = entry;
  entry.child = null;
  if (child) stopTree(child);
}

/** When a page last showed something of a plugin, by its id. */
const used = new Map();
const isUsed = (id) => Date.now() - (used.get(id) ?? 0) < UNUSED_MS;

const FOR_AGENTS = NodePath.join(HOME, "plugins-for-agents.md");
let told;
/** For the text that agents get before a chat starts. Written only when it changes. */
function tellAgents() {
  const text = agentsText([...findPlugins().values()].filter(isOn), PLUGINS);
  if (text === told) return;
  writeWhole(FOR_AGENTS, text);
  told = text;
}

let looking = false;
let again = false;
let nextLook;
/** Starts what should run and does not, stops what should not. Safe to call at any time. */
async function look() {
  if (looking) {
    again = true;
    return;
  }
  looking = true;
  clearTimeout(nextLook);
  try {
    tellAgents();
    const wanted = new Map();
    for (const plugin of findPlugins().values()) {
      if (!isOn(plugin)) continue;
      for (const service of plugin.services) {
        if (service.whenUsed && !isUsed(plugin.id)) continue;
        wanted.set(keyOf(plugin, service), { ...service, folder: plugin.folder });
      }
    }
    for (const [key, entry] of running) {
      const service = wanted.get(key);
      if (service && JSON.stringify(service) === entry.spec) continue;
      stop(entry);
      running.delete(key);
    }
    for (const [key, service] of wanted) {
      let entry = running.get(key);
      if (!entry) {
        entry = {
          spec: JSON.stringify(service),
          child: null,
          status: "stopped",
          problem: null,
          tries: 0,
          next: 0,
          log: null,
        };
        running.set(key, entry);
      }
      if (entry.child || Date.now() < entry.next) continue;
      // Somebody started it by hand: use that one, and take over when it goes away.
      if (service.port !== null && (await portTaken(service.port))) {
        Object.assign(entry, { status: "elsewhere", problem: null, next: 0 });
        continue;
      }
      start(key, service);
    }
  } catch (error) {
    console.error("Could not look after the background programs:", error);
  } finally {
    looking = false;
  }
  tellNews();
  if (again) {
    again = false;
    return look();
  }
  // Only when there is something to look at: programs that run well say it themselves when they stop.
  const times = [...running].flatMap(([key, entry]) => [
    ...(entry.child ? [] : [entry.status === "elsewhere" ? Date.now() + ELSEWHERE_MS : entry.next]),
    ...(JSON.parse(entry.spec).whenUsed
      ? [(used.get(key.slice(0, key.indexOf("/"))) ?? 0) + UNUSED_MS + 1_000]
      : []),
  ]);
  if (times.length > 0) {
    nextLook = setTimeout(() => void look(), Math.max(250, Math.min(...times) - Date.now()));
  }
}

function lastLines(file) {
  try {
    return NodeFS.readFileSync(file, "utf8")
      .trimEnd()
      .split("\n")
      .slice(-6)
      .join("\n")
      .slice(-1500);
  } catch {
    return "";
  }
}

function overview() {
  const plugins = [...findPlugins().values()].map((plugin) => ({
    id: plugin.id,
    name: plugin.name,
    description: plugin.description,
    version: plugin.version,
    beta: plugin.beta,
    private: plugin.private,
    startup: plugin.startup,
    shows: plugin.shows,
    folder: plugin.folder,
    linked: plugin.linked,
    main: plugin.main,
    style: plugin.style,
    hash: plugin.hash,
    error: plugin.error,
    market: isFromMarket(plugin),
    newer: isFromMarket(plugin) ? market.newer(plugin.id, plugin.version) : null,
    settings: plugin.settings,
    notes: plugin.notes,
    services: plugin.services.map((service) => {
      const entry = running.get(keyOf(plugin, service));
      const on = isOn(plugin) && entry !== undefined;
      return {
        name: service.name,
        port: service.port,
        whenUsed: service.whenUsed,
        status: on ? entry.status : "off",
        problem: on ? entry.problem : null,
        log: on && entry.status === "stopped" && entry.log ? lastLines(entry.log) : "",
      };
    }),
  }));
  return { folder: PLUGINS, on: state.on, values: state.settings, plugins };
}

/** Goes up with every change, also over a restart, so a page knows whether it has the newest. */
let version = Date.now();
let lastNews = "";
const waiting = new Set();
/** Wakes the pages that wait, but only when there is something new for them. */
function tellNews() {
  const news = JSON.stringify(overview());
  if (news === lastNews) return;
  lastNews = news;
  version++;
  for (const wake of waiting) wake();
}
const newest = () => ({ version, ...overview() });

/** Answers at once when the page has something old, and otherwise as soon as there is news. */
async function waitForNews(response, since) {
  if (since !== version) return true;
  await new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      waiting.delete(done);
      resolve();
    };
    const timer = setTimeout(done, NEWS_MS);
    waiting.add(done);
    response.once("close", done);
  });
  return since !== version;
}

/** What the background programs use now. Only asked for while somebody looks at Settings > Plugins. */
async function readLoad() {
  const loadOf = await readLoads();
  return Object.fromEntries(
    [...running].flatMap(([key, { child }]) => {
      const load = child?.pid ? loadOf(child.pid) : null;
      return load === null ? [] : [[key, load]];
    }),
  );
}

class Refused extends Error {}
const need = (ok, message) => {
  if (!ok) throw new Refused(message);
};
const dataFile = (id) => {
  need(typeof id === "string" && ID.test(id), "Which plugin?");
  return NodePath.join(STORAGE, `${id}.json`);
};
const readData = (id) => {
  try {
    return JSON.parse(NodeFS.readFileSync(dataFile(id), "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return {};
    throw error;
  }
};

/** What goes wrong there is for the owner to read, not a fault of ours. */
const fromMarket = (work) =>
  work.catch((error) => {
    throw new Refused(error.message);
  });

/** Only a folder that is in the list: the page must not be able to ask for any other. */
function pluginIn(folder) {
  const plugin = [...findPlugins().values()].find((entry) => entry.folder === folder);
  need(plugin, "That plugin is not there any more");
  return plugin;
}

/** Leaves a plugin's folder where it can be taken back from. */
function putAside(folder) {
  const removed = NodePath.join(HOME, "removed-plugins");
  NodeFS.mkdirSync(removed, { recursive: true });
  const stamp = new Date().toISOString().replaceAll(/[:.]/g, "-");
  move(folder, NodePath.join(removed, `${NodePath.basename(folder)}-${stamp}`));
}

/** Stops the programs of a plugin and waits: Windows does not let go of the files of one that runs. */
async function stopAll(id) {
  const ends = [];
  for (const [key, entry] of running) {
    if (!key.startsWith(`${id}/`)) continue;
    const { child } = entry;
    if (child) {
      ends.push(
        new Promise((resolve) => {
          child.once("exit", resolve);
          setTimeout(resolve, 5_000);
        }),
      );
    }
    stop(entry);
    running.delete(key);
  }
  await Promise.all(ends);
}

/**
 * Puts a plugin that somebody sent in our folder, in place of an older one with the same id. With `wanted`
 * it comes from the marketplace, and never takes the place of one the owner has from elsewhere.
 */
async function install(bytes, wanted) {
  let files;
  try {
    files = readZip(bytes);
  } catch (error) {
    throw new Refused(error.message);
  }
  // Packed as a folder or as what is in it: both are fine.
  const manifest = files
    .map(({ name }) => name)
    .filter((name) => /^([^/]+\/)?plugin\.json$/.test(name))
    .toSorted((left, right) => left.length - right.length)[0];
  need(manifest, "There is no plugin.json in it");
  const inside = manifest.slice(0, -"plugin.json".length);
  const fresh = NodePath.join(PLUGINS, `.new-${process.pid}-${Date.now()}`);
  try {
    for (const { name, mode, data } of files) {
      if (!name.startsWith(inside)) continue;
      const file = NodePath.join(fresh, name.slice(inside.length));
      NodeFS.mkdirSync(NodePath.dirname(file), { recursive: true });
      NodeFS.writeFileSync(file, data, { mode: mode & 0o100 ? 0o755 : 0o644 });
    }
    let plugin;
    try {
      plugin = readManifest(fresh);
    } catch (error) {
      throw new Refused(error.message);
    }
    const old = findPlugins().get(plugin.id);
    if (wanted) {
      need(
        plugin.id === wanted.id && plugin.version === wanted.version,
        "The file is of another plugin than the marketplace says",
      );
      need(
        !old || isFromMarket(old),
        `You already have a plugin of your own called "${wanted.id}"`,
      );
    }
    need(!old?.linked, `"${plugin.name}" is already used from ${old?.folder}. Take that off first`);
    await stopAll(plugin.id);
    const place = old?.folder ?? NodePath.join(PLUGINS, plugin.id);
    if (NodeFS.existsSync(place)) putAside(place);
    move(fresh, place);
    if (wanted) state.market[plugin.id] = plugin.version;
    else delete state.market[plugin.id];
    saveState();
    return plugin.id;
  } finally {
    known = null;
    NodeFS.rmSync(fresh, { recursive: true, force: true });
  }
}

/** Settings > Import: what T3 Code has, and how the last import went. */
function importOverview() {
  const list = options.t3
    ? listChats(NodePath.resolve(options.t3), HOME)
    : { found: false, chats: [] };
  let last = null;
  try {
    last = JSON.parse(NodeFS.readFileSync(NodePath.join(HOME, "import", "result.json"), "utf8"));
  } catch {
    // Nothing was imported yet.
  }
  return { ...list, last };
}

const ACTIONS = {
  /** Leaves the wish for the app, which closes, brings the chats in and opens again. */
  import({ roots }) {
    need(
      Array.isArray(roots) && roots.length > 0 && roots.every((id) => typeof id === "string"),
      "Choose a chat first",
    );
    need(process.send, "Only the Freefall app can do this, not a host that runs by itself");
    const { chats } = importOverview();
    const known = new Set(chats.map((chat) => chat.id));
    need(
      roots.every((id) => known.has(id)),
      "T3 Code does not have one of these chats any more",
    );
    const folder = NodePath.join(HOME, "import");
    NodeFS.mkdirSync(folder, { recursive: true });
    writeWhole(NodePath.join(folder, "request.json"), JSON.stringify({ roots }));
    // After the answer is out.
    setTimeout(() => process.send("relaunch"), 300);
  },
  /** Built-in parts of the app are switched here too, so the id does not have to be a folder. */
  switch({ id, on }) {
    need(
      typeof id === "string" && ID.test(id) && typeof on === "boolean",
      "Which plugin, on or off?",
    );
    state.on[id] = on;
    saveState();
  },
  settings({ id, values }) {
    need(
      typeof id === "string" && ID.test(id) && values && typeof values === "object",
      "Which settings?",
    );
    state.settings[id] = { ...state.settings[id], ...values };
    saveState();
  },
  /** Uses a plugin from where it is, for one that lives in a project. */
  link({ folder }) {
    const typed = typeof folder === "string" ? typedFolder(folder) : "";
    need(NodePath.isAbsolute(typed), "Give the whole path of the folder");
    const place = NodePath.resolve(typed);
    need(
      NodeFS.existsSync(NodePath.join(place, "plugin.json")),
      "There is no plugin.json in that folder",
    );
    const { id } = readManifest(place);
    need(!findPlugins().has(id), `There is already a plugin called "${id}"`);
    state.folders.push(place);
    saveState();
    known = null;
  },
  /** A linked folder is only forgotten; a plugin of our own goes to a folder it can be taken back from. */
  async remove({ folder }) {
    const plugin = pluginIn(folder);
    if (plugin.error === null) {
      // Off first, so nothing starts its programs again while they stop.
      delete state.on[plugin.id];
      saveState();
      await stopAll(plugin.id);
    }
    if (plugin.linked) state.folders = state.folders.filter((entry) => entry !== folder);
    else {
      delete state.on[plugin.id];
      delete state.market[plugin.id];
      // A broken one has no id of its own.
      delete state.market[NodePath.basename(folder)];
      putAside(folder);
    }
    saveState();
    known = null;
  },
  async restart({ id, name }) {
    const entry = running.get(`${id}/${name}`);
    need(entry, "That program is not switched on");
    need(entry.status !== "elsewhere", "Another program started it, so only that one can stop it");
    stop(entry);
    Object.assign(entry, { status: "stopped", tries: 0, next: Date.now() + 700 });
    await new Promise((resolve) => setTimeout(resolve, 800));
  },
  store({ id, key, value, most }) {
    need(typeof key === "string" && key.length > 0 && key.length <= 200, "Which key?");
    const data = readData(id);
    if (value === undefined || value === null) delete data[key];
    else data[key] = value;
    // Of a list that only grows, such as answers on cards, the oldest go.
    if (Number.isInteger(most) && most > 0) {
      for (const old of Object.keys(data).slice(0, -most)) delete data[old];
    }
    writeWhole(dataFile(id), JSON.stringify(data));
  },
};

function send(response, status, body) {
  response.writeHead(status, {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  response.end(JSON.stringify(body));
}

async function bytesOf(request, most) {
  const parts = [];
  let size = 0;
  for await (const part of request) {
    size += part.length;
    need(size <= most, "That is too much at once");
    parts.push(part);
  }
  return Buffer.concat(parts);
}

async function bodyOf(request, most = MAX_BODY) {
  const bytes = await bytesOf(request, most);
  try {
    return JSON.parse(bytes.toString("utf8")) ?? {};
  } catch {
    throw new Refused("That is not JSON");
  }
}

/** /files/<plugin>/@<hash>/<path>, only of plugins that are on. The hash makes a changed file a new address. */
function sendFile(response, pathname) {
  const [id, ...rest] = pathname.slice("/files/".length).split("/").map(decodeURIComponent);
  if (rest[0]?.startsWith("@")) rest.shift();
  const plugin = findPlugins().get(id);
  if (!plugin || !isOn(plugin)) return send(response, 404, { error: "That plugin is not on" });
  const root = NodeFS.realpathSync(plugin.folder);
  let file;
  try {
    file = NodeFS.realpathSync(NodePath.join(root, ...rest));
  } catch {
    return send(response, 404, { error: "No such file" });
  }
  if (!file.startsWith(root + NodePath.sep) || !NodeFS.statSync(file).isFile()) {
    return send(response, 404, { error: "No such file" });
  }
  response.writeHead(200, {
    "Content-Type": TYPES[NodePath.extname(file).toLowerCase()] ?? "application/octet-stream",
    "Cache-Control": "no-cache",
    "X-Content-Type-Options": "nosniff",
  });
  NodeFS.createReadStream(file)
    .on("error", () => response.destroy())
    .pipe(response);
}

/** /web/<plugin>/<name>/<route>: a program of a plugin that is on, and only what its plugin.json names. */
function passOn(request, response, url) {
  const [, , id, name, ...rest] = url.pathname.split("/");
  const route = rest.join("/");
  const plugin = findPlugins().get(id);
  const service =
    plugin && isOn(plugin) && plugin.services.find(({ web }) => web !== null && web.name === name);
  if (!service) return send(response, 404, { error: "Nothing here" });
  const { [request.method === "POST" ? "post" : "get"]: open, path } = service.web;
  if (!["GET", "POST"].includes(request.method) || !open.includes(route)) {
    return send(response, 403, { error: "Not allowed" });
  }
  const type = request.headers["content-type"];
  const upstream = NodeHttp.request(
    {
      host: "127.0.0.1",
      port: service.port,
      path: path + route + url.search,
      method: request.method,
      headers: { host: `localhost:${service.port}`, ...(type ? { "content-type": type } : {}) },
    },
    (answer) => {
      response.writeHead(answer.statusCode ?? 502, answer.headers);
      answer.on("error", () => response.destroy()).pipe(response);
    },
  );
  upstream.on("error", () => {
    if (response.headersSent) response.destroy();
    else send(response, 502, { error: `"${service.name}" does not answer`, kind: "offline" });
  });
  response.on("close", () => upstream.destroy());
  request.pipe(upstream);
}

const sameKey = (given) =>
  typeof given === "string" &&
  given.length === KEY.length &&
  NodeCrypto.timingSafeEqual(Buffer.from(given), Buffer.from(KEY));

/** Settings > Plugins > Browse > Put yours in, see publish.mjs. */
const PUBLISH = {
  "sign-in": () => publish.signIn(),
  "sign-out": () => publish.signOut(),
  send: ({ folder, ...given }) => publish.send(ownIn(folder), given),
  forget({ id }) {
    need(typeof id === "string" && ID.test(id), "Which plugin?");
    publish.forget(id);
    return {};
  },
};
function ownIn(folder) {
  const plugin = pluginIn(folder);
  need(plugin.error === null, `This plugin does not work yet: ${plugin.error}`);
  need(!isFromMarket(plugin), "It came from the marketplace");
  return plugin;
}

const server = NodeHttp.createServer(async (request, response) => {
  try {
    if (!sameKey(request.headers["x-freefall-key"]))
      return send(response, 403, { error: "Not allowed" });
    const url = new URL(request.url ?? "/", "http://localhost");
    if (url.pathname.startsWith("/web/")) return passOn(request, response, url);
    if (request.method === "GET") {
      if (url.pathname === "/api/plugins") {
        const now = Date.now();
        let woken = false;
        for (const id of (url.searchParams.get("using") ?? "").split(",").filter(Boolean)) {
          woken ||= !isUsed(id);
          used.set(id, now);
        }
        if (woken) await look();
        const news = await waitForNews(response, Number(url.searchParams.get("since")));
        return news ? send(response, 200, newest()) : response.writeHead(204).end();
      }
      if (url.pathname === "/api/load") return send(response, 200, await readLoad());
      if (url.pathname === "/api/alerts") return send(response, 200, alerts.overview());
      if (url.pathname === "/api/market") return send(response, 200, await market.list());
      if (url.pathname === "/api/market-picture") {
        const { name, bytes } = await fromMarket(market.picture(url.searchParams.get("id")));
        response.writeHead(200, {
          "Content-Type": TYPES[NodePath.extname(name).toLowerCase()] ?? "application/octet-stream",
          "Cache-Control": "private, max-age=86400",
          "X-Content-Type-Options": "nosniff",
        });
        return response.end(bytes);
      }
      if (url.pathname === "/api/publish/account") {
        return send(response, 200, await publish.account());
      }
      if (url.pathname === "/api/publish/sent") {
        return send(response, 200, { sent: await publish.sent() });
      }
      if (url.pathname === "/api/publish/look") {
        const { folder } = ownIn(url.searchParams.get("folder"));
        // The newest list, or the last one we have: it says which version comes next.
        await market.list();
        return send(response, 200, publish.prepare({ folder }));
      }
      if (url.pathname === "/api/publish/picture") {
        const { folder } = ownIn(url.searchParams.get("folder"));
        const name = url.searchParams.get("name") ?? "";
        const bytes = publish.picture(folder, name);
        response.writeHead(200, {
          "Content-Type": TYPES[NodePath.extname(name).toLowerCase()] ?? "image/jpeg",
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
        });
        return response.end(bytes);
      }
      if (url.pathname === "/api/import") return send(response, 200, importOverview());
      if (url.pathname === "/api/data")
        return send(response, 200, readData(url.searchParams.get("id")));
      if (url.pathname === "/api/share" || url.pathname === "/api/pack") {
        const plugin = pluginIn(url.searchParams.get("folder"));
        need(plugin.error === null, `This plugin does not work yet: ${plugin.error}`);
        if (url.pathname === "/api/share") return send(response, 200, lookAtShare(plugin.folder));
        const bytes = await packPlugin(plugin.folder);
        response.writeHead(200, { "Content-Type": "application/zip", "Cache-Control": "no-store" });
        return response.end(bytes);
      }
      if (url.pathname.startsWith("/files/")) return sendFile(response, url.pathname);
      return send(response, 404, { error: "Nothing here" });
    }
    const name = url.pathname.replace(/^\/api\//, "");
    if (request.method === "POST" && name === "install") {
      const id = await install(await bytesOf(request, MAX_PLUGIN_FILE));
      await look();
      return send(response, 200, { installed: id, ...newest() });
    }
    if (request.method === "POST" && name === "market-install") {
      const { id } = await bodyOf(request);
      need(typeof id === "string" && ID.test(id), "Which plugin?");
      const { bytes, version: wanted } = await fromMarket(market.download(id));
      await install(bytes, { id, version: wanted });
      await look();
      return send(response, 200, { installed: id, ...newest() });
    }
    if (request.method === "POST" && name.startsWith("publish/")) {
      const action = name.slice("publish/".length);
      if (!Object.hasOwn(PUBLISH, action)) return send(response, 404, { error: "Nothing here" });
      return send(response, 200, await PUBLISH[action](await bodyOf(request, MAX_PUBLISH)));
    }
    if (request.method === "POST" && name.startsWith("alerts/")) {
      const body = await bodyOf(request);
      return send(response, 200, await alerts.run(name.slice("alerts/".length), body));
    }
    if (request.method !== "POST" || !Object.hasOwn(ACTIONS, name)) {
      return send(response, 404, { error: "Nothing here" });
    }
    await ACTIONS[name](await bodyOf(request));
    if (name === "store") return send(response, 200, {});
    watchFolders();
    await look();
    send(response, 200, newest());
  } catch (error) {
    if (response.headersSent) return response.destroy();
    if (!(error instanceof Refused)) console.error(error);
    send(response, error instanceof Refused ? 400 : 500, { error: error.message });
  }
});

for (const folder of [HOME, PLUGINS, LOGS, STORAGE])
  NodeFS.mkdirSync(folder, { recursive: true, mode: 0o700 });
state = readState();
const market = makeMarket({
  home: HOME,
  write: writeWhole,
  inUse: () => Object.keys(state.market).length > 0,
  // Also stops one that was taken off.
  changed() {
    known = null;
    void look();
  },
});
const publish = makePublish({
  home: HOME,
  write: writeWhole,
  find: market.find,
  refuse: (message) => new Refused(message),
});
const alerts = makeAlerts({
  home: HOME,
  write: writeWhole,
  wants: () => ({
    on: state.on.alerts !== false,
    always: state.settings.alerts?.always === true,
  }),
  refuse: (message) => new Refused(message),
});
// The guide belongs to this version of the app, so agents always read the right one.
NodeFS.copyFileSync(NodePath.join(RESOURCES, "PLUGINS.md"), NodePath.join(PLUGINS, "PLUGINS.md"));
NodeFS.copyFileSync(NodePath.join(RESOURCES, "manifest.mjs"), NodePath.join(PLUGINS, ".check.mjs"));
NodeFS.copyFileSync(NodePath.join(RESOURCES, "off.mjs"), NodePath.join(PLUGINS, ".off.mjs"));
// A folder with a dot is no plugin: this one is only there to read.
NodeFS.cpSync(NodePath.join(RESOURCES, "example-notes"), NodePath.join(PLUGINS, ".example"), {
  recursive: true,
});
if (!NodeFS.existsSync(STATE)) saveState();

const READY = NodePath.join(HOME, "plugin-host.json");
let port = Number(options.port);
server.on("error", (error) => {
  if (error.code !== "EADDRINUSE" || port === 0) {
    console.error(error);
    process.exit(1);
  }
  // Another program has our usual port; everybody reads the real one from plugin-host.json.
  port = 0;
  server.listen(0, "127.0.0.1");
});
server.on("listening", () => {
  port = server.address().port;
  writeWhole(READY, JSON.stringify({ port, key: KEY, pid: process.pid }));
  console.log(`Plugins of ${PLUGINS} on http://127.0.0.1:${port}`);
  watchFolders();
  void look();
  alerts.start();
  market.start();
  // The system can miss a change, or a disk comes back. Everything else goes by news.
  setInterval(() => {
    watchFolders();
    filesChanged();
  }, 5 * 60_000);
});
server.listen(port, "127.0.0.1");

let leaving = false;
function leave() {
  if (leaving) return;
  leaving = true;
  alerts.stop();
  market.stop();
  publish.stop();
  // Another program may use one that is marked "keep"; the next start finds it on its port.
  for (const entry of running.values()) if (!JSON.parse(entry.spec).keep) stop(entry);
  try {
    if (JSON.parse(NodeFS.readFileSync(READY, "utf8")).pid === process.pid) NodeFS.rmSync(READY);
  } catch {
    // Already gone.
  }
  process.exit(0);
}
process.on("SIGTERM", leave);
process.on("SIGINT", leave);
// The app holds the other end; it closes too when the app is killed.
if (process.send) process.on("disconnect", leave);
