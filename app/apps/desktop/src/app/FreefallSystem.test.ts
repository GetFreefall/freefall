// oxlint-disable effecttsgo/node-builtin-import -- Looks at real folders, and at how programs start on each system.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { afterAll, assert, it } from "vite-plus/test";

import { badName, checkPlugin } from "../../resources/freefall/manifest.mjs";
import {
  findProgram,
  loadOfGroups,
  loadOfTrees,
  startOf,
  typedFolder,
} from "../../resources/freefall/system.mjs";

const RESOURCES = NodePath.join(import.meta.dirname, "../../resources/freefall");
const home = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "freefall-system-"));
afterAll(() => NodeFS.rmSync(home, { recursive: true, force: true }));

const only =
  (...files: readonly string[]) =>
  (file: string) =>
    files.includes(file);
const windows = (...files: readonly string[]) => ({
  cwd: "C:\\plugins\\words",
  env: { Path: "C:\\Windows;C:\\Tools", PATHEXT: ".COM;.EXE;.CMD", ComSpec: "C:\\cmd.exe" },
  platform: "win32" as const,
  node: "C:\\Freefall.exe",
  exists: only(...files),
});
const linux = (...files: readonly string[]) => ({
  cwd: "/plugins/words",
  env: { PATH: "/usr/bin:/bin" },
  platform: "linux" as const,
  node: "/opt/freefall",
  exists: only(...files),
});

it("finds a program as a terminal of that system does", () => {
  assert.equal(findProgram("node", windows("C:\\Tools\\node.exe")), "C:\\Tools\\node.exe");
  assert.equal(
    findProgram("npm", windows("C:\\Tools\\npm", "C:\\Tools\\npm.cmd")),
    "C:\\Tools\\npm.cmd",
  );
  const own = "C:\\plugins\\words\\bin\\tool.exe";
  assert.equal(findProgram("./bin/tool.exe", windows(own)), own);
  assert.equal(findProgram("./bin/tool", windows(own)), own);
  assert.equal(findProgram("node", linux("/bin/node")), "/bin/node");
  assert.equal(
    findProgram("./bin/tool", linux("/plugins/words/bin/tool")),
    "/plugins/words/bin/tool",
  );
  assert.isNull(findProgram("tool", linux("/plugins/words/tool")));
});

it("runs node with the app itself where nobody installed it", () => {
  for (const [place, app] of [
    [windows(), "C:\\Freefall.exe"],
    [linux(), "/opt/freefall"],
  ] as const) {
    const start = startOf(["node", "server.mjs"], place);
    assert.equal(start.file, app);
    assert.deepEqual(start.args, ["server.mjs"]);
    assert.equal(start.options.env.ELECTRON_RUN_AS_NODE, "1");
  }
  const found = startOf(["node", "a.mjs"], linux("/bin/node"));
  assert.equal(found.file, "/bin/node");
  assert.isUndefined(found.options.env.ELECTRON_RUN_AS_NODE);
});

it("starts scripts with node, and .cmd files with the shell they need", () => {
  const script = startOf(["./server.mjs", "--fast"], windows("C:\\Tools\\node.exe"));
  assert.equal(script.file, "C:\\Tools\\node.exe");
  assert.deepEqual(script.args, ["C:\\plugins\\words\\server.mjs", "--fast"]);
  const shell = startOf(["npm", "run", "a b"], windows("C:\\Tools\\npm.cmd"));
  assert.equal(shell.file, "C:\\cmd.exe");
  assert.equal(shell.args.at(-1), '""C:\\Tools\\npm.cmd" "run" "a b""');
  assert.isTrue(shell.options.windowsVerbatimArguments);
});

it("opens no window on Windows, and lets only a program that is kept outlive the app", () => {
  const detached = (place: object, keep: boolean) =>
    startOf(["node"], { ...windows(), ...place, keep }).options.detached;
  assert.isFalse(detached({}, false));
  assert.isTrue(detached({}, true));
  assert.isTrue(detached(linux(), false));
  assert.isTrue(startOf(["node"], windows()).options.windowsHide);
});

it("adds up what a program and everything it started use", () => {
  const groups = loadOfGroups("  10  2048  1.5\n  10  1024  2.0\n  11  9999  9.0\n");
  assert.deepEqual(groups(10), { megabytes: 3, cpu: 4 });
  assert.isNull(groups(12));
  const mb = 1024 * 1024;
  const trees = loadOfTrees(
    [`0 0 0 700`, `10 1 ${mb} 1`, `20 10 ${2 * mb} 2`, `30 20 ${3 * mb} 3`, `40 1 ${mb} 50`].join(
      "\r\n",
    ),
  );
  assert.deepEqual(trees(10), { megabytes: 6, cpu: 6 });
  assert.isNull(trees(99));
});

it("takes a folder as somebody types or pastes it", () => {
  assert.equal(typedFolder(" ~/words "), NodePath.join(NodeOS.homedir(), "words"));
  assert.equal(typedFolder('"C:\\My plugins\\words"'), "C:\\My plugins\\words");
  assert.equal(typedFolder("/a/~b"), "/a/~b");
});

it("knows the file names Windows cannot have", () => {
  for (const name of ["con", "NUL.txt", "a:b", "what?.png", "dot.", "space "]) {
    assert.isTrue(badName(name), name);
  }
  for (const name of ["console.js", "FOR CLAUDE.md", ".check.mjs", "common"]) {
    assert.isFalse(badName(name), name);
  }
});

const plugin = (id: string, services: readonly object[], files: Record<string, string> = {}) => {
  const folder = NodePath.join(home, id);
  NodeFS.mkdirSync(folder, { recursive: true });
  NodeFS.writeFileSync(
    NodePath.join(folder, "plugin.json"),
    JSON.stringify({ id, name: id, services }),
  );
  for (const [name, text] of Object.entries(files))
    NodeFS.writeFileSync(NodePath.join(folder, name), text);
  return folder;
};

it("says what in a plugin would not work on another system", () => {
  const tool = { mac: ["./tool"], linux: ["./tool"] };
  const notes = checkPlugin(
    plugin(
      "stuck",
      [
        { name: "A", command: tool },
        { name: "B", command: ["bash", "run.sh"] },
        { name: "C", command: ["/usr/local/bin/tool"] },
        { name: "D", command: ["./tool"] },
        { name: "E", command: ["bin\\tool"] },
      ],
      { tool: "", "main.js": 'const place = "/Users/somebody/words";' },
    ),
  ).join("\n");
  for (const part of [
    '"A" has no command for Windows',
    '"bash" is not on every system',
    '"C": the command is a place on one computer',
    '"D": ./tool is given for all systems',
    '"E": write "/"',
    "main.js names a folder of one computer: /Users/somebody",
  ]) {
    assert.include(notes, part);
  }
  const good = plugin("good", [{ name: "A", command: ["node", "server.mjs"] }], {
    "server.mjs": "",
  });
  assert.deepEqual(checkPlugin(good), []);
  assert.deepEqual(checkPlugin(NodePath.join(RESOURCES, "example-notes")), []);
});

it("runs as a program of its own for an agent", () => {
  const check = NodePath.join(home, ".check.mjs");
  NodeFS.copyFileSync(NodePath.join(RESOURCES, "manifest.mjs"), check);
  const run = (id: string) =>
    NodeChildProcess.spawnSync(process.execPath, [check, NodePath.join(home, id)], {
      encoding: "utf8",
    });
  assert.match(run("good").stdout, /^Good on Windows, Mac and Linux\r?\nNo "agents" text/);
  assert.equal(run("stuck").status, 1);
  assert.include(run("nowhere").stdout, "There is no plugin.json");
});
