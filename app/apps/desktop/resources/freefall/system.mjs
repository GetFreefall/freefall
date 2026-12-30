// What differs between Windows, Mac and Linux when a plugin's programs run. Each function can be told
// which system it is for, so all three are tested on any of them.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

// oxlint-disable-next-line t3code/no-global-process-runtime -- A program of its own, without Effect; the functions take the platform for the tests.
const HERE = process.platform;
const pathOf = (platform) => (platform === "win32" ? NodePath.win32 : NodePath.posix);
const isFile = (file) => {
  try {
    return NodeFS.statSync(file).isFile();
  } catch {
    return false;
  }
};

/** Windows calls it "Path" or "PATH", and a copy of the environment no longer sees them as one. */
function environmentValue(env, name) {
  const key = Object.keys(env).find((entry) => entry.toUpperCase() === name);
  return key === undefined ? undefined : env[key];
}

/** The file a terminal would run for this name, or null. On Windows the ending may be left out. */
export function findProgram(name, { cwd, env, platform = HERE, exists = isFile }) {
  const path = pathOf(platform);
  const windows = platform === "win32";
  const endings = windows
    ? ["", ...(environmentValue(env, "PATHEXT") || ".COM;.EXE;.BAT;.CMD").split(";")]
    : [""];
  const own = name.includes("/") || (windows && name.includes("\\"));
  const folders = own
    ? [cwd]
    : (environmentValue(env, "PATH") ?? "").split(path.delimiter).filter(Boolean);
  for (const folder of folders) {
    for (const ending of endings) {
      // On Windows, a bare file without an ending in PATH is a script for another system.
      if (windows && !own && ending === "" && path.extname(name) === "") continue;
      const file = path.resolve(folder, name + ending.toLowerCase());
      if (exists(file)) return file;
    }
  }
  return null;
}

const quoted = (part) => `"${part.replaceAll('"', '""')}"`;

/**
 * How to start a plugin's command. "node" always works, also for somebody who does not have it: the app
 * brings one. A .js or .mjs file of the plugin runs with it too, and .cmd files get the shell they need.
 */
export function startOf(command, options) {
  const { cwd, env: given, keep = false, platform = HERE, node = process.execPath } = options;
  const env = { ...given };
  delete env.ELECTRON_RUN_AS_NODE;
  const windows = platform === "win32";
  // On Windows a detached program gets a window of its own, so only one that outlives the app is.
  // On the others it makes a group, which stops as one.
  const base = { cwd, env, detached: !windows || keep, windowsHide: true };
  let [name, ...args] = command;
  if (/\.[cm]?js$/i.test(name))
    [name, args] = ["node", [pathOf(platform).resolve(cwd, name), ...args]];
  const file = findProgram(name, { ...options, env, platform });
  if (file === null && name === "node") {
    return { file: node, args, options: { ...base, env: { ...env, ELECTRON_RUN_AS_NODE: "1" } } };
  }
  if (file !== null && windows && /\.(cmd|bat)$/i.test(file)) {
    return {
      file: environmentValue(env, "COMSPEC") ?? "cmd.exe",
      args: ["/d", "/s", "/c", `"${[file, ...args].map(quoted).join(" ")}"`],
      options: { ...base, windowsVerbatimArguments: true },
    };
  }
  // Not found: starting it anyway gives the system's own words for what is wrong.
  return { file: file ?? name, args, options: base };
}

/** A zip made on Windows does not know which files are programs. */
export function allowToRun(file) {
  if (HERE === "win32") return;
  try {
    const { mode } = NodeFS.statSync(file);
    if ((mode & 0o100) === 0) NodeFS.chmodSync(file, mode | 0o755);
  } catch {
    // Starting it says what is wrong.
  }
}

/** Stops a program and everything it started. */
export function stopTree(child) {
  if (!child.pid) return;
  if (HERE === "win32") {
    // Waits for it, because the app may be closing and would take this down before it has done its work.
    NodeChildProcess.spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], {
      windowsHide: true,
      stdio: "ignore",
      timeout: 4_000,
    });
    return;
  }
  try {
    process.kill(-child.pid, "SIGTERM");
  } catch {
    child.kill("SIGTERM");
  }
}

const rounded = ({ megabytes, cpu }) => ({
  megabytes: Math.round(megabytes),
  cpu: Math.round(cpu),
});

/** From `ps -Ao pgid=,rss=,pcpu=`: every program with what it started, by the pid of the first. */
export function loadOfGroups(text) {
  const groups = new Map();
  for (const line of text.trim().split("\n")) {
    const [group, kilobytes, cpu] = line.trim().split(/\s+/).map(Number);
    const sum = groups.get(group) ?? { megabytes: 0, cpu: 0 };
    groups.set(group, { megabytes: sum.megabytes + kilobytes / 1024, cpu: sum.cpu + cpu });
  }
  return (pid) => (groups.has(pid) ? rounded(groups.get(pid)) : null);
}

/** From Windows' own counters, one "pid parent bytes processor" on a line. */
export function loadOfTrees(text) {
  const all = new Map();
  const children = new Map();
  for (const line of text.trim().split(/\r?\n/)) {
    const [pid, parent, bytes, cpu] = line.trim().split(/\s+/).map(Number);
    // The idle process and the total are both number 0.
    if (!pid) continue;
    all.set(pid, { megabytes: bytes / 1024 / 1024, cpu });
    children.set(parent, [...(children.get(parent) ?? []), pid]);
  }
  return (pid) => {
    if (!all.has(pid)) return null;
    const sum = { megabytes: 0, cpu: 0 };
    const seen = new Set();
    const open = [pid];
    while (open.length > 0) {
      const next = open.pop();
      if (seen.has(next)) continue;
      seen.add(next);
      const { megabytes = 0, cpu = 0 } = all.get(next) ?? {};
      sum.megabytes += megabytes;
      sum.cpu += cpu;
      open.push(...(children.get(next) ?? []));
    }
    return rounded(sum);
  };
}

const COUNTERS =
  'Get-CimInstance Win32_PerfFormattedData_PerfProc_Process | ForEach-Object { "$($_.IDProcess) $($_.CreatingProcessID) $($_.WorkingSetPrivate) $($_.PercentProcessorTime)" }';

/** Memory and processor use now, as a question by pid. Answers null for everything when it cannot be read. */
export function readLoads() {
  const [program, args, read] =
    HERE === "win32"
      ? ["powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", COUNTERS], loadOfTrees]
      : ["ps", ["-Ao", "pgid=,rss=,pcpu="], loadOfGroups];
  return new Promise((resolve) => {
    NodeChildProcess.execFile(
      program,
      args,
      { windowsHide: true, timeout: 10_000, maxBuffer: 4_000_000 },
      (error, text) => resolve(error ? () => null : read(text)),
    );
  });
}

const BUSY = new Set(["EPERM", "EACCES", "EBUSY"]);
/** Moves a file or folder. On Windows a virus scanner often still holds what was just written. */
export function move(from, to) {
  for (let left = HERE === "win32" ? 10 : 0; ; left--) {
    try {
      return NodeFS.renameSync(from, to);
    } catch (error) {
      if (left === 0 || !BUSY.has(error.code)) throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
    }
  }
}

/** A folder as somebody types or pastes it: with ~, or in the quotes Windows puts around a copied path. */
export function typedFolder(text) {
  const plain = text.trim().replace(/^"(.*)"$/, "$1");
  return /^~(?=$|[\\/])/.test(plain) ? NodePath.join(NodeOS.homedir(), plain.slice(1)) : plain;
}
