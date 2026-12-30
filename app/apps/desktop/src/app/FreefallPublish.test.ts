// oxlint-disable effecttsgo/node-builtin-import, effecttsgo/global-fetch -- Runs the real program in an empty folder.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeHttp from "node:http";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeUtil from "node:util";

import { afterAll, assert, beforeAll, beforeEach, it } from "vite-plus/test";

const HOST = NodePath.join(import.meta.dirname, "../../resources/freefall/host.mjs");
const home = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "freefall-publish-"));
const READY = NodePath.join(home, "plugin-host.json");
const UP = "getfreefall/marketplace";
const COPY = "Ada/marketplace";
const PICTURE = `data:image/png;base64,${Buffer.from("a picture").toString("base64")}`;
const SECRET = `ghp_${"a".repeat(36)}`;

interface Pull {
  readonly number: number;
  title: string;
  body: string;
  readonly head: string;
  state: string;
  merged_at: string | null;
}
/** A pretend GitHub, with only what Freefall asks of it. */
const github = {
  /** Signed in with a token: who, and what it may. */
  login: "Ada",
  scopes: "public_repo",
  mayPush: false,
  /** What the page for the code says: first "not yet", then this. */
  answers: [] as object[],
  /** How often the copy is not ready yet. */
  notReady: 0,
  staleCopy: false,
  blobs: new Map<string, Buffer>(),
  trees: new Map<string, Map<string, string>>(),
  commits: new Map<string, { readonly tree: string; readonly parents: readonly string[] }>(),
  copyRefs: new Map<string, string>(),
  pulls: [] as Pull[],
  comments: [] as object[],
  asked: [] as string[],
};
let made = 0;
const name = (kind: string) => `${kind}${++made}`;
const reset = () => {
  github.login = "Ada";
  github.scopes = "public_repo";
  github.mayPush = false;
  github.answers = [];
  github.notReady = 0;
  github.staleCopy = false;
  github.trees = new Map([
    [
      "tree0",
      new Map([
        ["README.md", "readme"],
        ["plugins/old/plugin.json", "old1"],
        ["plugins/old/gone.js", "old2"],
        ["plugins/other/main.js", "other"],
      ]),
    ],
  ]);
  github.commits = new Map([["main1", { tree: "tree0", parents: [] }]]);
  github.copyRefs = new Map();
  github.pulls = [];
  github.comments = [];
  github.asked = [];
};

const LIST = {
  format: 1,
  plugins: [
    ["old", "1.2.0", "Ada"],
    ["other", "1.0.0", "bob"],
  ].map(([id, version, maker]) => ({
    id,
    name: id,
    version,
    maker,
    file: `${id}.zip`,
    sha256: "0".repeat(64),
  })),
  blocked: [],
};

type Answer = readonly [status: number, body: unknown];
function answer(method: string, url: URL, body: any): Answer {
  const { pathname } = url;
  const route = `${method} ${pathname}`;
  if (pathname === "/list.json") return [200, LIST];
  if (route === "POST /login/device/code") {
    assert.deepEqual(body, { client_id: "freefall-test", scope: "public_repo" });
    const verification_uri = "https://github.com/login/device";
    return [200, { device_code: "d", user_code: "ABCD-1234", verification_uri, interval: 1 }];
  }
  if (route === "POST /login/oauth/access_token") {
    return [200, github.answers.shift() ?? { error: "authorization_pending" }];
  }
  if (route === "GET /user") return [200, { login: github.login }];
  if (route === `GET /repos/${UP}`) return [200, { permissions: { push: github.mayPush } }];
  if (route === `POST /repos/${UP}/forks`) {
    github.copyRefs.set("heads/main", "main1");
    return [202, { full_name: COPY, default_branch: "main" }];
  }
  if (route === `POST /repos/${COPY}/merge-upstream`) {
    return github.staleCopy ? [409, { message: "conflict" }] : [200, {}];
  }
  const ref = new RegExp(`^/repos/${COPY}/git/ref(?:s)?/(.+)$`).exec(pathname)?.[1];
  if (ref !== undefined && method === "GET") {
    if (github.notReady-- > 0) return [409, { message: "Git Repository is empty." }];
    const sha = github.copyRefs.get(ref);
    return sha ? [200, { object: { sha } }] : [404, { message: "Not Found" }];
  }
  if (ref !== undefined && method === "PATCH") {
    if (!github.copyRefs.has(ref)) return [422, { message: "Reference does not exist" }];
    github.copyRefs.set(ref, body.sha);
    return [200, {}];
  }
  if (route === `POST /repos/${COPY}/git/refs`) {
    github.copyRefs.set(body.ref.slice("refs/".length), body.sha);
    return [201, {}];
  }
  const commit = new RegExp(`^/repos/${COPY}/git/commits/(.+)$`).exec(pathname)?.[1];
  if (commit) return [200, { tree: { sha: github.commits.get(commit)!.tree } }];
  const tree = new RegExp(`^/repos/${COPY}/git/trees/(.+)$`).exec(pathname)?.[1];
  if (tree) {
    const entries = [...github.trees.get(tree)!].map(([path, sha]) => ({
      path,
      sha,
      type: "blob",
    }));
    return [200, { tree: entries }];
  }
  if (route === `POST /repos/${COPY}/git/blobs`) {
    const sha = name("blob");
    github.blobs.set(sha, Buffer.from(body.content, "base64"));
    return [201, { sha }];
  }
  if (route === `POST /repos/${COPY}/git/trees`) {
    const next = new Map(github.trees.get(body.base_tree));
    for (const { path, sha } of body.tree) {
      if (sha === null) assert.isTrue(next.delete(path), `${path} was not there to delete`);
      else next.set(path, sha);
    }
    const sha = name("tree");
    github.trees.set(sha, next);
    return [201, { sha }];
  }
  if (route === `POST /repos/${COPY}/git/commits`) {
    const sha = name("commit");
    github.commits.set(sha, body);
    return [201, { sha }];
  }
  if (route === `GET /repos/${UP}/pulls`) {
    const head = url.searchParams.get("head");
    return [200, github.pulls.filter((pull) => pull.head === head && pull.state === "open")];
  }
  if (route === `POST /repos/${UP}/pulls`) {
    assert.equal(body.base, "main");
    const number = github.pulls.length + 1;
    const html_url = `https://github.com/${UP}/pull/${number}`;
    const pull = {
      ...body,
      number,
      html_url,
      state: "open",
      merged_at: null,
      user: { login: "Ada" },
    };
    github.pulls.push(pull);
    return [201, pull];
  }
  const pull = github.pulls[Number(/\/(?:pulls|issues)\/(\d+)/.exec(pathname)?.[1]) - 1];
  if (pull && pathname.endsWith("/comments")) return [200, github.comments];
  if (pull) return [200, method === "PATCH" ? Object.assign(pull, body) : pull];
  return [404, { message: `Nothing at ${route}` }];
}
const server = NodeHttp.createServer(async (request, response) => {
  const parts: Buffer[] = [];
  for await (const part of request) parts.push(part);
  const url = new URL(request.url ?? "/", "http://localhost");
  github.asked.push(`${request.method} ${url.pathname}`);
  const text = Buffer.concat(parts).toString("utf8");
  const [status, body] = answer(request.method ?? "GET", url, text === "" ? {} : JSON.parse(text));
  response.writeHead(status, { "x-oauth-scopes": github.scopes }).end(JSON.stringify(body));
});

let host: NodeChildProcess.ChildProcess;
let address: { readonly port: number; readonly key: string };
// oxlint-disable-next-line t3code/no-real-time-wait-in-tests, effecttsgo/global-timers -- the program runs outside the test, with its own clock
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const ask = async (path: string, body?: object) => {
  const response = await fetch(`http://127.0.0.1:${address.port}/api/${path}`, {
    headers: { "x-freefall-key": address.key },
    ...(body === undefined ? {} : { method: "POST", body: JSON.stringify(body) }),
  });
  return (await response.json()) as any;
};
const folderOf = (id: string) => NodePath.join(home, "plugins", id);
const put = (id: string, manifest: object, files: Readonly<Record<string, string>> = {}) => {
  const all = {
    "plugin.json": JSON.stringify({ id, name: id, version: "1.0.0", main: "main.js", ...manifest }),
    "main.js": "export default function () {}\n",
    ...files,
  };
  for (const [file, text] of Object.entries(all)) {
    const path = NodePath.join(folderOf(id), file);
    NodeFS.mkdirSync(NodePath.dirname(path), { recursive: true });
    NodeFS.writeFileSync(path, text);
  }
};
const at = (path: string, id: string, more = "") =>
  `publish/${path}?folder=${encodeURIComponent(folderOf(id))}${more}`;
const send = (id: string, more: object = {}) =>
  ask("publish/send", {
    folder: folderOf(id),
    name: "Coffee count",
    description: "Counts your coffees beside every chat.",
    picture: PICTURE,
    ...more,
  });
const signIn = async () => {
  github.answers = [{ error: "authorization_pending" }, { access_token: "t" }];
  assert.deepInclude((await ask("publish/sign-in", {})).waiting, { code: "ABCD-1234" });
  for (let left = 100; left > 0; left--) {
    const account = await ask("publish/account");
    if (account.waiting === null) return account;
    await wait(20);
  }
  throw new Error("It keeps waiting");
};
/** What stands in the plugin's folder on GitHub, on the branch of the last request. */
const onGitHub = (id: string) => {
  const commit = github.commits.get(github.copyRefs.get(`heads/plugin-${id}`)!)!;
  return github.trees.get(commit.tree)!;
};

beforeAll(async () => {
  reset();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const pretend = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  host = NodeChildProcess.spawn(process.execPath, [HOST, home, "--port", "0"], {
    stdio: "inherit",
    env: {
      ...process.env,
      FREEFALL_MARKET: pretend,
      FREEFALL_GITHUB: pretend,
      FREEFALL_GITHUB_CLIENT: "freefall-test",
    },
  });
  for (let left = 200; !NodeFS.existsSync(READY) && left > 0; left--) await wait(50);
  address = JSON.parse(NodeFS.readFileSync(READY, "utf8"));
  put(
    "coffee",
    { description: "Coffees", icon: "stays" },
    { ".market/2.png": "two", ".market/1.png": "one", ".DS_Store": "x", "lib/a.js": "// a\n" },
  );
  put("old", { version: "1.0.0", description: "It was there already" });
  put("other", { description: "Same id as somebody else's" });
  put("mine", { private: true });
  put("leak", { description: "Has a key" }, { "key.js": `const key = "${SECRET}";\n` });
  await ask("plugins?since=0");
  await wait(600);
});
beforeEach(reset);
afterAll(async () => {
  host.kill("SIGTERM");
  await new Promise((resolve) => host.once("exit", resolve));
  server.close();
  NodeFS.rmSync(home, { recursive: true, force: true });
});

it("shows what goes in, and sends nothing before the owner says so", async () => {
  const ready = await ask(at("look", "coffee"));
  assert.deepInclude(ready, { id: "coffee", description: "Coffees", version: "1.0.0" });
  assert.deepEqual(ready.pictures, [".market/1.png", ".market/2.png"]);
  assert.deepEqual([ready.problems, ready.update], [[], null]);
  const old = await ask(at("look", "old"));
  assert.deepInclude(old, { version: "1.2.1", update: { version: "1.2.0", maker: "Ada" } });
  assert.match((await ask(at("look", "leak"))).problems.join(), /key\.js looks like it has a key/);
  assert.match((await ask(at("look", "mine"))).error, /private/);
  assert.match((await ask(at("picture", "coffee", "&name=../old/plugin.json"))).error, /picture/);
  assert.match((await ask("publish/look?folder=/etc")).error, /not there/);
  assert.match((await send("coffee")).error, /Sign in/);
  assert.deepEqual(
    github.asked.filter((line) => line !== "GET /list.json"),
    [],
  );
});

it("signs in with a code, and takes no login that may not do it", async () => {
  github.scopes = "gist";
  assert.deepInclude(await signIn(), {
    login: null,
    problem: "GitHub did not allow it. Try again",
  });
  github.scopes = "public_repo";
  assert.deepInclude(await signIn(), { login: "Ada", problem: null });
  assert.isNull((await ask("publish/sign-out", {})).login);
  github.answers = [{ error: "access_denied" }];
  await ask("publish/sign-in", {});
  await wait(200);
  assert.deepInclude(await ask("publish/account"), { login: null, waiting: null });
  const kept = NodeFS.readdirSync(home).filter((file) => file.endsWith(".json"));
  for (const file of kept) {
    assert.notInclude(NodeFS.readFileSync(NodePath.join(home, file), "utf8"), "access_token");
  }
});

it("sends a new plugin, and everything of it that belongs there", async () => {
  await signIn();
  github.notReady = 3;
  const sent = await send("coffee", { news: "Try it with a big cup" });
  assert.equal(sent.address, `https://github.com/${UP}/pull/1`);
  const [pull] = github.pulls;
  assert.deepInclude(pull, { title: "Add Coffee count 1.0.0", head: "Ada:plugin-coffee" });
  assert.match(pull!.body, /Counts your coffees[^]*big cup/);
  const tree = onGitHub("coffee");
  const files = [...tree.keys()].filter((path) => path.startsWith("plugins/coffee/"));
  assert.sameMembers(
    files,
    ["plugin.json", "market.json", "main.js", "lib/a.js", "picture.png"].map(
      (file) => `plugins/coffee/${file}`,
    ),
  );
  assert.isTrue(tree.has("plugins/other/main.js") && tree.has("README.md"));
  const read = (file: string) => github.blobs.get(tree.get(`plugins/coffee/${file}`)!)!.toString();
  assert.deepEqual(JSON.parse(read("market.json")), { maker: "Ada", picture: "picture.png" });
  assert.deepInclude(JSON.parse(read("plugin.json")), { name: "Coffee count", icon: "stays" });
  assert.equal(read("picture.png"), "a picture");

  // Once more, after something had to be fixed: the same request, with the new files.
  await send("coffee", { name: "Coffees" });
  assert.lengthOf(github.pulls, 1);
  assert.equal(pull!.title, "Add Coffees 1.0.0");

  github.comments = [
    {
      user: { login: "github-actions[bot]", type: "Bot" },
      body: "## Not yet: fix this first\n\n- One `thing`\n- Two\n\n**New plugin:** `x`\n- not this",
    },
    { user: { login: "bob", type: "User" }, body: "Nice" },
  ];
  const [status] = (await ask("publish/sent")).sent;
  assert.deepInclude(status, { state: "fix", said: ["One thing", "Two"], answered: true });
});

it("sends a newer version, without the files that are gone", async () => {
  await signIn();
  github.staleCopy = true; // They changed their copy by hand.
  await send("old", { name: "Old" });
  assert.equal(github.pulls[0]!.title, "Update Old 1.2.1");
  const files = [...onGitHub("old").keys()].filter((path) => path.startsWith("plugins/old/"));
  assert.notInclude(files, "plugins/old/gone.js");
  const own = JSON.parse(
    NodeFS.readFileSync(NodePath.join(folderOf("old"), "plugin.json"), "utf8"),
  );
  assert.equal(own.version, "1.2.1");
});

it("stops before anything is on GitHub when it may not go in", async () => {
  await signIn();
  assert.match((await send("other")).error, /bob already has a plugin "other"/);
  assert.match((await send("leak")).error, /key\.js looks like it has a key/);
  assert.match((await send("mine")).error, /private/);
  assert.match((await send("coffee", { picture: "data:text/html;base64,AA==" })).error, /picture/);
  assert.match((await send("coffee", { description: "a".repeat(201) })).error, /200/);
  assert.isFalse(github.asked.some((line) => /forks|blobs|POST .*pulls/.test(line)));
  // Somebody of the team may, and the maker stays who it was.
  github.mayPush = true;
  await send("other", { name: "Other" });
  const market = onGitHub("other").get("plugins/other/market.json")!;
  assert.equal(JSON.parse(github.blobs.get(market)!.toString()).maker, "bob");
});

it("lets an agent switch a plugin off, and never on", async () => {
  await ask("switch", { id: "coffee", on: true });
  const run = NodeUtil.promisify(NodeChildProcess.execFile);
  const off = async (...args: readonly string[]) => {
    const script = NodePath.join(home, "plugins", ".off.mjs");
    return (await run(process.execPath, [script, ...args]).catch((error) => error))
      .stdout as string;
  };
  assert.match(await off("coffee"), /is off now. Change it right in .*coffee/);
  assert.isFalse((await ask("plugins?since=0")).on.coffee);
  assert.match(await off("coffee"), /was off already/);
  assert.match(await off("coffeee"), /There is no plugin "coffeee"\. There are: .*coffee/);
  assert.match(await off(), /Usage/);
});
