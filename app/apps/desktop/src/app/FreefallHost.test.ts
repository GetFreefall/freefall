// oxlint-disable effecttsgo/node-builtin-import, effecttsgo/global-timers, effecttsgo/global-fetch -- Runs the real program in an empty folder.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeHttp from "node:http";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeZlib from "node:zlib";

import { afterAll, assert, beforeAll, it } from "vite-plus/test";

import { readZip } from "../../resources/freefall/zip.mjs";

const HOST = NodePath.join(import.meta.dirname, "../../resources/freefall/host.mjs");
const home = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "freefall-host-"));
const READY = NodePath.join(home, "plugin-host.json");
let host: NodeChildProcess.ChildProcess;
let address: { readonly port: number; readonly key: string };

// oxlint-disable-next-line t3code/no-real-time-wait-in-tests -- the program runs outside the test, with its own clock
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
async function until<T>(read: () => T | Promise<T>, good: (value: T) => boolean): Promise<T> {
  for (let left = 100; ; left--) {
    const value = await read();
    if (good(value)) return value;
    if (left === 0) throw new Error(`Never came: ${JSON.stringify(value)}`);
    await wait(50);
  }
}

interface Entry {
  readonly name: string;
  readonly text: string;
  readonly mode?: number;
}
/** A zip as other programs make it, with one file packed and the next one not. */
function zip(entries: readonly Entry[]): Buffer {
  const parts: Buffer[] = [];
  const list: Buffer[] = [];
  let at = 0;
  for (const [index, { name, text, mode = 0o100644 }] of entries.entries()) {
    const raw = Buffer.from(text);
    const packed = index % 2 === 0 ? NodeZlib.deflateRawSync(raw) : raw;
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0);
    head.writeUInt16LE(name.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(index % 2 === 0 ? 8 : 0, 10);
    entry.writeUInt32LE(packed.length, 20);
    entry.writeUInt32LE(raw.length, 24);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE((mode << 16) >>> 0, 38);
    entry.writeUInt32LE(at, 42);
    parts.push(head, Buffer.from(name), packed);
    list.push(entry, Buffer.from(name));
    at += 30 + name.length + packed.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, ...list, end]);
}

const ask = (path: string, body?: BodyInit) =>
  fetch(`http://127.0.0.1:${address.port}${path}`, {
    headers: { "x-freefall-key": address.key },
    ...(body === undefined ? {} : { method: "POST", body }),
  });
const tell = (action: string, body: object) => ask(`/api/${action}`, JSON.stringify(body));
const overview = async (query = "") => (await ask(`/api/plugins${query}`)).json() as Promise<any>;
const find = async (id: string, query = "") =>
  (await overview(query)).plugins.find((plugin: { id: string }) => plugin.id === id);

const plugin = (id: string, extra: object = {}) => ({
  name: `${id}/plugin.json`,
  text: JSON.stringify({ id, name: id, ...extra }),
});

beforeAll(async () => {
  host = NodeChildProcess.spawn(process.execPath, [HOST, home, "--port", "0"], {
    stdio: "inherit",
  });
  await until(
    () => NodeFS.existsSync(READY),
    (there) => there,
  );
  address = JSON.parse(NodeFS.readFileSync(READY, "utf8"));
});
afterAll(async () => {
  host.kill("SIGTERM");
  await new Promise((resolve) => host.once("exit", resolve));
  NodeFS.rmSync(home, { recursive: true, force: true });
});

it("puts a plugin somebody sent in its place, off, and keeps the old one of an update", async () => {
  const file = (text: string) =>
    zip([plugin("sent", { main: "main.js", beta: true }), { name: "sent/main.js", text }]);
  const answer = await (await ask("/api/install", new Uint8Array(file("one")))).json();
  assert.equal((answer as { installed: string }).installed, "sent");
  const first = await find("sent");
  assert.isTrue(first.beta);
  assert.isUndefined((await overview()).on.sent);

  await tell("switch", { id: "sent", on: true });
  await ask("/api/install", new Uint8Array(file("two, longer")));
  const second = await find("sent");
  assert.notEqual(second.hash, first.hash);
  assert.isTrue((await overview()).on.sent);
  assert.equal(await (await ask(`/files/sent/@${second.hash}/main.js`)).text(), "two, longer");
  assert.lengthOf(NodeFS.readdirSync(NodePath.join(home, "removed-plugins")), 1);
});

it("refuses files that are no plugin or want out of their folder", async () => {
  const refused = async (bytes: Buffer) => {
    const answer = await ask("/api/install", new Uint8Array(bytes));
    assert.equal(answer.status, 400);
    return ((await answer.json()) as { error: string }).error;
  };
  assert.include(await refused(Buffer.from("hello")), "not a plugin file");
  assert.include(await refused(zip([{ name: "a.txt", text: "a" }])), "no plugin.json");
  assert.include(await refused(zip([plugin("x"), { name: "x/../../y", text: "a" }])), "outside");
  assert.include(await refused(zip([plugin("x"), { name: "/tmp/y", text: "a" }])), "outside");
  assert.include(await refused(zip([plugin("x"), { name: "x/a:b", text: "a" }])), "Windows cannot");
  const link = { name: "x/link", text: "/etc/passwd", mode: 0o120777 };
  assert.include(await refused(zip([plugin("x"), link])), "is a link");
  assert.isUndefined(await find("x"));
  assert.isFalse(
    NodeFS.readdirSync(NodePath.join(home, "plugins")).some((name) => name.startsWith(".new")),
  );
});

it("makes a file of a plugin that another Freefall takes, without what is private", async () => {
  const folder = NodePath.join(home, "plugins", "gift");
  const write = (name: string, text: string, mode = 0o644) => {
    NodeFS.mkdirSync(NodePath.dirname(NodePath.join(folder, name)), { recursive: true });
    NodeFS.writeFileSync(NodePath.join(folder, name), text, { mode });
  };
  const key = `sk-${"a1".repeat(15)}`;
  write("plugin.json", JSON.stringify({ id: "gift", name: "Gift", version: "1.2 beta" }));
  write("main.js", `const words = "é".repeat(3); // ${"long ".repeat(500)}`);
  write("lib/run", "#!/bin/sh", 0o755);
  write("lib/key.js", `const key = "${key}"; const home = "/Users/somebody/x";`);
  write(".env", "SECRET=1");
  write("node_modules/big/index.js", "1");
  await until(
    () => find("gift"),
    (there) => there !== undefined,
  );
  const query = `folder=${encodeURIComponent(folder)}`;
  const look = (await (await ask(`/api/share?${query}`)).json()) as any;
  assert.equal(look.file, "gift-1.2-beta.zip");
  assert.equal(look.files, 4);
  assert.sameMembers(look.leftOut, [".env", "node_modules"]);
  assert.isTrue(look.notes.some((note: string) => note.startsWith("lib/key.js looks like")));
  assert.isTrue(look.notes.some((note: string) => note.includes("/Users/somebody")));
  assert.notInclude(JSON.stringify(look), key);

  const packed = Buffer.from(await (await ask(`/api/pack?${query}`)).arrayBuffer());
  const files = new Map(readZip(packed).map((file) => [file.name, file]));
  assert.sameMembers(
    [...files.keys()],
    ["gift/plugin.json", "gift/main.js", "gift/lib/run", "gift/lib/key.js"],
  );
  assert.equal(
    String(files.get("gift/main.js")!.data),
    NodeFS.readFileSync(NodePath.join(folder, "main.js"), "utf8"),
  );
  // oxlint-disable-next-line t3code/no-global-process-runtime -- a test, without Effect
  if (process.platform !== "win32") {
    assert.equal(files.get("gift/lib/run")!.mode, 0o755);
    // Another program finds nothing wrong with it either.
    const file = NodePath.join(home, "gift.zip");
    NodeFS.writeFileSync(file, packed);
    assert.include(
      NodeChildProcess.execFileSync("unzip", ["-t", file], { encoding: "utf8" }),
      "No errors detected",
    );
  }
  const answer = await ask("/api/install", new Uint8Array(packed));
  assert.equal(((await answer.json()) as { installed: string }).installed, "gift");
  // No other folder of the computer.
  assert.equal((await ask(`/api/pack?folder=${encodeURIComponent(home)}`)).status, 400);
});

it("stops the programs of a plugin before it takes the plugin away", async () => {
  const command = [process.execPath, "-e", "setInterval(() => {}, 1000)"];
  await ask(
    "/api/install",
    new Uint8Array(zip([plugin("busy", { services: [{ name: "Busy", command, port: null }] })])),
  );
  await tell("switch", { id: "busy", on: true });
  assert.equal((await find("busy")).services[0].status, "running");
  const load = (await (await ask("/api/load")).json()) as Record<string, unknown>;
  assert.property(load, "busy/Busy");
  assert.equal((await tell("remove", { folder: (await find("busy")).folder })).status, 200);
  assert.isUndefined(await find("busy"));
  assert.notProperty((await (await ask("/api/load")).json()) as object, "busy/Busy");
  assert.isUndefined((await overview()).on.busy);
});

it("reads what other programs packed", () => {
  const files = readZip(
    zip([
      { name: "a", text: "aaaa" },
      { name: "b", text: "b" },
    ]),
  );
  assert.deepEqual(
    files.map(({ name, data }) => [name, String(data)]),
    [
      ["a", "aaaa"],
      ["b", "b"],
    ],
  );
});

it("answers a waiting page as soon as a file changes, and not before", async () => {
  const { version } = await overview();
  const news = overview(`?since=${version}`);
  const early = await Promise.race([news.then(() => "early"), wait(600).then(() => "waiting")]);
  assert.equal(early, "waiting");
  const folder = NodePath.join(home, "plugins", "fresh");
  NodeFS.mkdirSync(folder);
  NodeFS.writeFileSync(NodePath.join(folder, "plugin.json"), JSON.stringify({ name: "Fresh" }));
  const { plugins } = await news;
  assert.isTrue(plugins.some(({ name }: { name: string }) => name === "Fresh"));
});

it("tells agents about a plugin only while it is on", async () => {
  const read = () => NodeFS.readFileSync(NodePath.join(home, "plugins-for-agents.md"), "utf8");
  const agents = "Write a `gallery` block for pictures.";
  await ask("/api/install", new Uint8Array(zip([plugin("gallery", { agents })])));
  assert.notInclude(read(), agents);
  await tell("switch", { id: "gallery", on: true });
  assert.include(read(), agents);
  await tell("switch", { id: "gallery", on: false });
  assert.notInclude(read(), agents);
});

it("runs a program for a plugin that is used, and leaves one nobody looks at off", async () => {
  const command = [process.execPath, "-e", "setInterval(() => {}, 1000)"];
  await ask(
    "/api/install",
    new Uint8Array(
      zip([
        plugin("lazy", {
          services: [
            { name: "Lazy", command, when: "used" },
            { name: "Always", command: { mac: command, linux: command, windows: command } },
            { name: "Nowhere", command: {} },
          ],
        }),
      ]),
    ),
  );
  await tell("switch", { id: "lazy", on: true });
  const statuses = async (query = "") =>
    (await find("lazy", query)).services.map((service: any) => `${service.name} ${service.status}`);
  assert.deepEqual(await statuses(), ["Lazy off", "Always running"]);
  assert.deepEqual(await statuses("?using=lazy"), ["Lazy running", "Always running"]);
  await tell("switch", { id: "lazy", on: false });
  assert.deepEqual(await statuses(), ["Lazy off", "Always off"]);
});

it("makes a program of the plugin runnable, starts a script with node, and uses a folder by ~", async () => {
  const ready = NodePath.join(home, "ready.txt");
  const text = `require("node:fs").writeFileSync(${JSON.stringify(ready)}, "yes"); setInterval(() => {}, 1000);`;
  await ask(
    "/api/install",
    new Uint8Array(
      zip([
        plugin("script", { services: [{ name: "Script", command: ["./run.cjs"] }] }),
        { name: "script/run.cjs", text },
      ]),
    ),
  );
  assert.deepEqual((await find("script")).notes, []);
  await tell("switch", { id: "script", on: true });
  await until(
    () => NodeFS.existsSync(ready),
    (there) => there,
  );
  const load = (await (await ask("/api/load")).json()) as Record<string, { megabytes: number }>;
  assert.isAbove(load["script/Script"]!.megabytes, 1);
  await tell("switch", { id: "script", on: false });
  const answer = await tell("link", { folder: "~/no-such-plugin-folder" });
  assert.include(
    ((await answer.json()) as { error: string }).error,
    "no plugin.json in that folder",
  );
});

it("forgets the oldest of what a plugin stores when it asks for a limit", async () => {
  for (const key of ["a", "b", "c"]) await tell("store", { id: "cards", key, value: 1, most: 2 });
  assert.deepEqual(await (await ask("/api/data?id=cards")).json(), { b: 1, c: 1 });
});

it("passes on only what a plugin that is on names of its own program", async () => {
  const asked: string[] = [];
  const program = NodeHttp.createServer((request, response) => {
    asked.push(`${request.method} ${request.url} ${request.headers["x-freefall-key"] ?? "no key"}`);
    request.pipe(response);
  });
  await new Promise<void>((resolve) => program.listen(0, "127.0.0.1", resolve));
  const { port } = program.address() as { port: number };
  const web = { name: "words", path: "/api/", get: ["list"], post: ["add"] };
  const services = [{ name: "Words", command: ["node", "server.mjs"], port, web }];
  await ask("/api/install", new Uint8Array(zip([plugin("words", { services })])));

  assert.equal((await ask("/web/words/words/list")).status, 404);
  await tell("switch", { id: "words", on: true });
  assert.equal((await ask("/web/words/words/list?of=a")).status, 200);
  assert.equal(await (await ask("/web/words/words/add", "one")).text(), "one");
  assert.equal((await ask("/web/words/words/add")).status, 403);
  assert.equal((await ask("/web/words/words/list/../secret")).status, 403);
  assert.equal((await ask("/web/words/other/list")).status, 404);
  assert.deepEqual(asked, ["GET /api/list?of=a no key", "POST /api/add no key"]);
  await tell("switch", { id: "words", on: false });
  program.close();
});
