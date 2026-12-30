// oxlint-disable effecttsgo/node-builtin-import, effecttsgo/global-fetch -- Runs the real program in an empty folder.
import * as NodeChildProcess from "node:child_process";
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodeHttp from "node:http";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { afterAll, assert, beforeAll, it } from "vite-plus/test";

import { isNewer, readList } from "../../resources/freefall/market.mjs";
import { makeZip } from "../../resources/freefall/zip.mjs";

const HOST = NodePath.join(import.meta.dirname, "../../resources/freefall/host.mjs");
const home = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "freefall-market-"));
const READY = NodePath.join(home, "plugin-host.json");
let host: NodeChildProcess.ChildProcess;
let address: { readonly port: number; readonly key: string };
/** What the pretend marketplace has, by file name. */
const shop = new Map<string, Buffer>();
const market = NodeHttp.createServer((request, response) => {
  const file = shop.get((request.url ?? "").slice(1));
  response.writeHead(file ? 200 : 404).end(file);
});

// oxlint-disable-next-line t3code/no-real-time-wait-in-tests, effecttsgo/global-timers -- the program runs outside the test, with its own clock
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const start = async () => {
  host = NodeChildProcess.spawn(process.execPath, [HOST, home, "--port", "0"], {
    stdio: "inherit",
    env: {
      ...process.env,
      FREEFALL_MARKET: `http://127.0.0.1:${(market.address() as { port: number }).port}`,
    },
  });
  for (let left = 200; !NodeFS.existsSync(READY) && left > 0; left--) await wait(50);
  address = JSON.parse(NodeFS.readFileSync(READY, "utf8"));
};
const stop = async () => {
  host.kill("SIGTERM");
  await new Promise((resolve) => host.once("exit", resolve));
};
const ask = (path: string, body?: object) =>
  fetch(`http://127.0.0.1:${address.port}/api/${path}`, {
    headers: { "x-freefall-key": address.key },
    ...(body === undefined ? {} : { method: "POST", body: JSON.stringify(body) }),
  });
const json = async (path: string, body?: object) => (await ask(path, body)).json() as Promise<any>;
const find = async (id: string) =>
  (await json("plugins")).plugins.find((plugin: { id: string }) => plugin.id === id);

const pack = (id: string, version: string, extra: object = {}) =>
  makeZip([
    {
      name: `${id}/plugin.json`,
      mode: 0o644,
      data: Buffer.from(JSON.stringify({ id, name: id, version, ...extra })),
    },
  ]);
const offer = async (id: string, version: string, blocked: object[] = []) => {
  const bytes = await pack(id, version);
  const file = `${id}-${version}.zip`;
  shop.set(file, Buffer.from(bytes));
  shop.set(`${id}.png`, Buffer.from("picture"));
  const sha256 = NodeCrypto.createHash("sha256").update(bytes).digest("hex");
  shop.set(
    "list.json",
    Buffer.from(
      JSON.stringify({
        format: 1,
        plugins: [{ id, name: "Timer", version, file, sha256, picture: `${id}.png`, maker: "me" }],
        blocked,
      }),
    ),
  );
};

beforeAll(async () => {
  await new Promise<void>((resolve) => market.listen(0, "127.0.0.1", resolve));
  await start();
});
afterAll(async () => {
  await stop();
  market.close();
  NodeFS.rmSync(home, { recursive: true, force: true });
});

it("knows which version is newer, and takes only what it understands from the list", () => {
  assert.isTrue(isNewer("1.10.0", "1.9.9"));
  assert.isFalse(isNewer("1.9.9", "1.10.0"));
  assert.isFalse(isNewer("1.0.0", "1.0.0"));
  assert.isFalse(isNewer("newest", "1.0.0"));
  const entry = { id: "a", version: "1.0.0", file: "a-1.0.0.zip", sha256: "0".repeat(64) };
  const { plugins } = readList({
    format: 1,
    plugins: [
      { ...entry, picture: "../secret.png" },
      { ...entry, id: "../b" },
      { ...entry, id: "c", file: "https://elsewhere.example/c.zip" },
      { ...entry, id: "d", sha256: "no" },
    ],
  });
  assert.deepEqual(
    plugins.map(({ id, picture }) => [id, picture]),
    [["a", null]],
  );
  assert.throws(() => readList({ format: 2 }), "too old");
});

it("adds a plugin from the marketplace, offers a newer version, and stops one that was taken off", async () => {
  assert.include((await json("market")).problem, "not open yet");

  await offer("timer", "1.0.0");
  assert.equal((await json("market")).plugins[0].name, "Timer");
  assert.equal(await (await ask("market-picture?id=timer")).text(), "picture");
  assert.equal((await json("market-install", { id: "timer" })).installed, "timer");
  assert.include(await find("timer"), { version: "1.0.0", market: true, newer: null, error: null });
  assert.isUndefined((await json("plugins")).on.timer);
  await json("switch", { id: "timer", on: true });

  // It asks again when it starts, and otherwise not for a while.
  await offer("timer", "1.1.0");
  await stop();
  await start();
  await json("market");
  assert.equal((await find("timer")).newer, "1.1.0");
  await json("market-install", { id: "timer" });
  assert.include(await find("timer"), { version: "1.1.0", newer: null });
  assert.isTrue((await json("plugins")).on.timer);

  await offer("timer", "1.1.0", [
    { id: "timer", reason: "It read passwords", versions: ["1.1.0"] },
  ]);
  await stop();
  await start();
  await json("market");
  assert.include((await find("timer")).error, "It read passwords");
});

it("does not add a file that is not the one that was checked, or in place of the owner's own", async () => {
  await stop();
  await offer("other", "1.0.0");
  shop.set(
    "other-1.0.0.zip",
    Buffer.from(await pack("other", "1.0.0", { description: "changed" })),
  );
  await start();
  await json("market");
  assert.include(
    (await json("market-install", { id: "other" })).error,
    "not the one that was checked",
  );
  assert.isUndefined(await find("other"));

  await stop();
  await offer("other", "1.0.0");
  const folder = NodePath.join(home, "plugins", "other");
  NodeFS.mkdirSync(folder);
  NodeFS.writeFileSync(NodePath.join(folder, "plugin.json"), JSON.stringify({ id: "other" }));
  await start();
  await json("market");
  assert.include((await json("market-install", { id: "other" })).error, "of your own");
  assert.isFalse((await find("other")).market);
});
