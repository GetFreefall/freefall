// Puts a plugin of the owner in the marketplace without them knowing how GitHub works: signs in there, makes
// their own copy of the marketplace, puts the plugin in it and asks to take it over (a pull request).
// Nothing leaves the computer before the owner presses Send.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeUtil from "node:util";

import { look } from "./look.mjs";
import { readManifest } from "./manifest.mjs";
import { isNewer } from "./market.mjs";
import { filesOf } from "./share.mjs";

const REPOSITORY = "getfreefall/marketplace";
/** The sign-in "Freefall" of the organization getfreefall on GitHub. Everybody may see this number. */
const CLIENT_ID = process.env.FREEFALL_GITHUB_CLIENT || "Ov23li1RaRyhnIBJwkXF";
/** For tests: one address that answers for both of GitHub's. */
const PRETEND = process.env.FREEFALL_GITHUB;
const API = PRETEND || "https://api.github.com";
const SITE = PRETEND || "https://github.com";
/** Makes a copy of a public repository and asks to take a change over. Nothing private. */
const SCOPE = "public_repo";
const WAIT_MS = 30_000;
const VERSION = /^\d+\.\d+\.\d+$/;
const PICTURE = /\.(?:png|jpe?g|webp|gif)$/i;
/** Pictures to choose from, made by an agent. The dot keeps them out of what people get. */
const PICTURES = ".market";
const MOST_PICTURES = 12;
const MOST_PICTURE = 25_000_000;
const STATUS_MS = 60_000;

const execFile = NodeUtil.promisify(NodeChildProcess.execFile);
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const same = (left, right) => left.toLowerCase() === right.toLowerCase();

/** The version it gets: its own when that is new, else the next one after what is there. */
export function versionFor(own, there) {
  const good = VERSION.test(own) ? own : "1.0.0";
  if (there === null || isNewer(good, there)) return good;
  const [first, second, third] = there.split(".").map(Number);
  return `${first}.${second}.${third + 1}`;
}

/** Changes a few things in a .json and leaves the rest as it is. */
function changeJson(file, changes) {
  let raw = {};
  try {
    raw = JSON.parse(NodeFS.readFileSync(file, "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  if (Object.entries(changes).every(([key, value]) => raw[key] === value)) return;
  NodeFS.writeFileSync(file, `${JSON.stringify({ ...raw, ...changes }, null, 2)}\n`);
}

/** The pictures the owner can choose from, the one it already has first. */
function picturesOf(folder) {
  const names = [];
  const add = (name) => {
    try {
      const { size } = NodeFS.lstatSync(NodePath.join(folder, name));
      if (PICTURE.test(name) && size > 0 && size <= MOST_PICTURE && !names.includes(name)) {
        names.push(name);
      }
    } catch {
      // Not there.
    }
  };
  try {
    const { picture } = JSON.parse(
      NodeFS.readFileSync(NodePath.join(folder, "market.json"), "utf8"),
    );
    if (typeof picture === "string" && NodePath.basename(picture) === picture) add(picture);
  } catch {
    // It was never in the marketplace.
  }
  for (const ending of ["png", "jpg", "jpeg", "webp", "gif"]) add(`picture.${ending}`);
  try {
    for (const name of NodeFS.readdirSync(NodePath.join(folder, PICTURES)).toSorted()) {
      add(`${PICTURES}/${name}`);
    }
  } catch {
    // An agent did not make any.
  }
  return names.slice(0, MOST_PICTURES);
}

/** What the marketplace would say of it. Without hidden files, which never go along. */
function lookAsMarket(folder, id) {
  const place = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "freefall-look-"));
  try {
    const copy = NodePath.join(place, id);
    NodeFS.mkdirSync(copy);
    for (const { name, path } of filesOf(folder).files) {
      const file = NodePath.join(copy, name);
      NodeFS.mkdirSync(NodePath.dirname(file), { recursive: true });
      NodeFS.copyFileSync(path, file);
    }
    return look(copy);
  } finally {
    NodeFS.rmSync(place, { recursive: true, force: true });
  }
}

/** A login that is already on this computer, from GitHub's own program. */
async function tokenOfGh() {
  if (PRETEND) return process.env.FREEFALL_GITHUB_TOKEN || null;
  const places = [
    "gh",
    "/opt/homebrew/bin/gh",
    "/usr/local/bin/gh",
    NodePath.join(NodeOS.homedir(), ".local/bin/gh"),
    "C:\\Program Files\\GitHub CLI\\gh.exe",
  ];
  for (const program of places) {
    try {
      const { stdout } = await execFile(program, ["auth", "token", "--hostname", "github.com"], {
        timeout: 10_000,
        windowsHide: true,
      });
      if (stdout.trim() !== "") return stdout.trim();
    } catch {
      // Not there, or nobody is signed in with it.
    }
  }
  return null;
}

class GitHubSaid extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function call(token, method, path, body) {
  let response;
  try {
    response = await fetch(`${API}${path}`, {
      method,
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "Freefall",
        "X-GitHub-Api-Version": "2022-11-28",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(WAIT_MS),
    });
  } catch {
    throw new GitHubSaid(0, "GitHub does not answer. Are you online?");
  }
  const answer = await response.json().catch(() => ({}));
  if (response.ok) return { answer, headers: response.headers };
  const said = [answer.message, ...(answer.errors ?? []).map((error) => error?.message)]
    .filter((line) => typeof line === "string")
    .join(". ");
  if (response.status === 401) {
    throw new GitHubSaid(401, "GitHub does not know this sign-in any more. Sign in again");
  }
  if (response.status === 429 || /rate limit/i.test(said)) {
    throw new GitHubSaid(429, "That was a lot for GitHub at once. Try again in a few minutes");
  }
  throw new GitHubSaid(response.status, `GitHub says: ${said || response.status}`);
}
const ask = async (...given) => (await call(...given)).answer;

async function site(path, body) {
  let response;
  try {
    response = await fetch(`${SITE}${path}`, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(WAIT_MS),
    });
  } catch {
    throw new Error("GitHub does not answer. Are you online?");
  }
  return response.json().catch(() => ({}));
}

/** `find` gives the plugin's entry in the marketplace, `refuse` makes an error for the owner to read. */
export function makePublish({ home, write, find, refuse }) {
  // The sign-in is only here, never in a file: with it somebody could change the owner's repositories.
  let account = null;
  let waiting = null;
  let problem = null;
  let ghAsked = false;

  const know = async (token) => {
    const { answer, headers } = await call(token, "GET", "/user");
    // Without the line it is a kind of login that does not say what it may.
    const may = headers.get("x-oauth-scopes");
    if (may !== null && !/\b(?:public_)?repo\b/.test(may)) return null;
    return { token, login: answer.login, picture: answer.avatar_url ?? null };
  };
  const accountNow = async () => {
    if (account === null && !ghAsked) {
      const token = await tokenOfGh();
      if (token !== null) {
        try {
          account = await know(token);
        } catch (error) {
          // Offline is no answer, so it asks again the next time.
          if (error.status !== 401) throw refuse(error.message);
        }
      }
      ghAsked = true;
    }
    return {
      login: account?.login ?? null,
      waiting: waiting === null ? null : { code: waiting.code, address: waiting.address },
      problem,
      canSignIn: CLIENT_ID !== "",
    };
  };

  const follow = async (mine, device) => {
    let every = device.interval ?? 5;
    const until = Date.now() + (device.expires_in ?? 900) * 1000;
    while (waiting === mine && Date.now() < until) {
      await pause(every * (PRETEND ? 20 : 1000));
      if (waiting !== mine) return;
      let answer;
      try {
        answer = await site("/login/oauth/access_token", {
          client_id: CLIENT_ID,
          device_code: device.device_code,
          grant_type: "urn:ietf:params:oauth:grant-type:device_code",
        });
        if (answer.access_token) account = await know(answer.access_token);
      } catch {
        continue; // Offline for a moment.
      }
      if (waiting !== mine) return;
      if (answer.error === "authorization_pending" || answer.error === undefined) {
        if (!answer.access_token) continue;
        waiting = null;
        if (account === null) problem = "GitHub did not allow it. Try again";
        return;
      }
      if (answer.error === "slow_down") {
        every = answer.interval ?? every + 5;
        continue;
      }
      waiting = null;
      problem =
        answer.error === "access_denied"
          ? "You said no on GitHub. Try again when you want to"
          : "The code is too old. Try again";
      return;
    }
    if (waiting === mine) {
      waiting = null;
      problem = "The code is too old. Try again";
    }
  };

  const FILE = NodePath.join(home, "published.json");
  let sent = {};
  try {
    sent = JSON.parse(NodeFS.readFileSync(FILE, "utf8"));
  } catch {
    // Nothing was sent yet.
  }
  const remember = () => write(FILE, `${JSON.stringify(sent, null, 2)}\n`);
  const statuses = new Map();

  /** How far the marketplace is with one that was sent. */
  const statusOf = async (id, { number, version }) => {
    const known = statuses.get(id);
    if (known && known.version === version && Date.now() - known.at < STATUS_MS) return known;
    const token = account?.token;
    const pull = await ask(token, "GET", `/repos/${REPOSITORY}/pulls/${number}`);
    let state = pull.merged_at ? "in" : pull.state === "closed" ? "closed" : "waiting";
    let said = [];
    let answered = false;
    if (state === "waiting") {
      const comments = await ask(
        token,
        "GET",
        `/repos/${REPOSITORY}/issues/${number}/comments?per_page=100`,
      );
      const check = comments.findLast(({ user }) => user?.login === "github-actions[bot]");
      if (check?.body?.startsWith("## Not yet")) {
        state = "fix";
        said = (check.body.split("\n**")[0].match(/^- .+/gm) ?? [])
          .map((line) => line.slice(2).replaceAll("`", ""))
          .slice(0, 10);
      }
      answered = comments.some(
        ({ user }) => user?.type !== "Bot" && !same(user?.login ?? "", pull.user?.login ?? ""),
      );
    }
    const status = { state, said, answered, version, at: Date.now() };
    statuses.set(id, status);
    return status;
  };

  /** The plugin as it would go in now, for the owner to look over. */
  const prepare = (plugin) => {
    const { folder } = plugin;
    const manifest = readManifest(folder);
    if (manifest.private)
      throw refuse("This plugin is private, so it cannot go in the marketplace");
    const there = find(manifest.id);
    const { problems, can } = lookAsMarket(folder, manifest.id);
    return {
      id: manifest.id,
      name: manifest.name,
      description: manifest.description,
      version: versionFor(manifest.version, there?.version ?? null),
      update: there === null ? null : { version: there.version, maker: there.maker },
      pictures: picturesOf(folder),
      can,
      // What the window itself asks for, or puts right, is not a problem.
      problems: problems.filter(
        (line) => !/market\.json|^The picture|^The version|`?description`?|^The name/i.test(line),
      ),
    };
  };

  /** Their own copy of the marketplace, with the newest of everything where that goes. */
  const copyOf = async (token, login) => {
    const fork = await ask(token, "POST", `/repos/${REPOSITORY}/forks`, {
      default_branch_only: true,
    });
    const name = fork.full_name;
    const main = fork.default_branch ?? "main";
    if (!same(name.split("/")[0], login)) throw refuse("GitHub made the copy somewhere else");
    // It is made in the background, which can take a while the first time.
    let head;
    for (let left = 40; head === undefined; left--) {
      try {
        head = (await ask(token, "GET", `/repos/${name}/git/ref/heads/${main}`)).object.sha;
      } catch (error) {
        if (left === 0 || ![404, 409].includes(error.status)) throw error;
        await pause(PRETEND ? 10 : 1500);
      }
    }
    try {
      await ask(token, "POST", `/repos/${name}/merge-upstream`, { branch: main });
      head = (await ask(token, "GET", `/repos/${name}/git/ref/heads/${main}`)).object.sha;
    } catch (error) {
      // They changed their copy by hand. The plugin only touches its own folder, so an older one will do.
      if (![409, 422].includes(error.status)) throw error;
    }
    return { name, head };
  };

  let sending = false;
  const send = async (plugin, given) => {
    if (sending) throw refuse("It is already on its way");
    if (account === null) throw refuse("Sign in to GitHub first");
    sending = true;
    try {
      const { token, login } = account;
      const { folder } = plugin;
      const ready = prepare(plugin);
      const { id, version } = ready;
      const name = String(given.name ?? "").trim();
      const description = String(given.description ?? "")
        .replaceAll(/\s+/g, " ")
        .trim();
      if (name === "" || name.length > 40) throw refuse("Give it a name of at most 40 characters");
      if (description === "" || description.length > 200) {
        throw refuse("Say in at most 200 characters what it does");
      }
      const picture = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(given.picture ?? "");
      if (picture === null) throw refuse("Give it a picture first");
      let maker = login;
      if (ready.update !== null && !same(ready.update.maker, login)) {
        const { permissions } = await ask(token, "GET", `/repos/${REPOSITORY}`);
        if (permissions?.push !== true) {
          throw refuse(
            `${ready.update.maker} already has a plugin "${id}" in the marketplace. Ask an agent to give yours another id`,
          );
        }
        maker = ready.update.maker;
      }
      // In the owner's folder too, so the next version starts with what they wrote here.
      const file = `picture.${picture[1] === "png" ? "png" : "jpg"}`;
      NodeFS.writeFileSync(NodePath.join(folder, file), Buffer.from(picture[2], "base64"));
      for (const other of ["picture.png", "picture.jpg"]) {
        if (other !== file) NodeFS.rmSync(NodePath.join(folder, other), { force: true });
      }
      changeJson(NodePath.join(folder, "plugin.json"), { name, description, version });
      changeJson(NodePath.join(folder, "market.json"), { maker, picture: file });
      const found = lookAsMarket(folder, id);
      if (found.problems.length > 0) {
        throw refuse(`Fix this first: ${found.problems.join("; ").replaceAll("`", "")}`);
      }

      const { name: copy, head } = await copyOf(token, login);
      const base = await ask(token, "GET", `/repos/${copy}/git/commits/${head}`);
      const place = `plugins/${id}/`;
      const now = await ask(token, "GET", `/repos/${copy}/git/trees/${base.tree.sha}?recursive=1`);
      const files = filesOf(folder).files;
      const tree = [];
      for (const { name: path, path: from } of files) {
        const { sha } = await ask(token, "POST", `/repos/${copy}/git/blobs`, {
          content: NodeFS.readFileSync(from).toString("base64"),
          encoding: "base64",
        });
        tree.push({ path: place + path, mode: "100644", type: "blob", sha });
      }
      const stay = new Set(tree.map(({ path }) => path));
      for (const { path, type } of now.tree) {
        if (type === "blob" && path.startsWith(place) && !stay.has(path)) {
          tree.push({ path, mode: "100644", type: "blob", sha: null });
        }
      }
      const title = `${ready.update === null ? "Add" : "Update"} ${name} ${version}`;
      const { sha: whole } = await ask(token, "POST", `/repos/${copy}/git/trees`, {
        base_tree: base.tree.sha,
        tree,
      });
      const { sha: commit } = await ask(token, "POST", `/repos/${copy}/git/commits`, {
        message: title,
        tree: whole,
        parents: [head],
      });
      const branch = `plugin-${id}`;
      try {
        await ask(token, "PATCH", `/repos/${copy}/git/refs/heads/${branch}`, {
          sha: commit,
          force: true,
        });
      } catch (error) {
        if (![404, 422].includes(error.status)) throw error;
        await ask(token, "POST", `/repos/${copy}/git/refs`, {
          ref: `refs/heads/${branch}`,
          sha: commit,
        });
      }
      const from = `${login}:${branch}`;
      const open = await ask(
        token,
        "GET",
        `/repos/${REPOSITORY}/pulls?state=open&head=${encodeURIComponent(from)}`,
      );
      const news = String(given.news ?? "")
        .trim()
        .slice(0, 2000);
      const text = [
        `**What does it do?** ${description}`,
        ...(news === "" ? [] : [`**What is new or good to know?** ${news}`]),
        "Sent from Freefall.",
      ].join("\n\n");
      const pull =
        open[0] === undefined
          ? await ask(token, "POST", `/repos/${REPOSITORY}/pulls`, {
              title,
              body: text,
              head: from,
              base: "main",
              maintainer_can_modify: true,
            })
          : await ask(token, "PATCH", `/repos/${REPOSITORY}/pulls/${open[0].number}`, {
              title,
              body: text,
            });
      sent[id] = { number: pull.number, address: pull.html_url, version, name };
      statuses.delete(id);
      remember();
      return { address: pull.html_url, version };
    } catch (error) {
      if (error instanceof GitHubSaid) {
        if (error.status === 401) account = null;
        throw refuse(error.message);
      }
      throw error;
    } finally {
      sending = false;
    }
  };

  return {
    account: accountNow,
    prepare,
    send,
    picture(folder, name) {
      if (!picturesOf(folder).includes(name)) throw refuse("That picture is not there any more");
      return NodeFS.readFileSync(NodePath.join(folder, name));
    },
    async signIn() {
      if (CLIENT_ID === "") throw refuse("This Freefall cannot sign in to GitHub yet. Update it");
      problem = null;
      const device = await site("/login/device/code", { client_id: CLIENT_ID, scope: SCOPE }).catch(
        (error) => {
          throw refuse(error.message);
        },
      );
      if (!device.user_code || !device.device_code) {
        throw refuse("GitHub does not give a code now. Try again in a few minutes");
      }
      const mine = { code: device.user_code, address: device.verification_uri };
      waiting = mine;
      void follow(mine, device);
      return accountNow();
    },
    signOut() {
      account = null;
      waiting = null;
      problem = null;
      ghAsked = true;
      return accountNow();
    },
    /** Everything that was sent and is not in the marketplace yet. */
    async sent() {
      const list = await Promise.all(
        Object.entries(sent).map(async ([id, entry]) => {
          const status = await statusOf(id, entry).catch(() => ({
            state: "unknown",
            said: [],
            answered: false,
          }));
          return { id, ...entry, ...status };
        }),
      );
      // Once it can be found under Browse, there is nothing left to follow.
      const there = list.filter(
        ({ id, state, version }) => state === "in" && !isNewer(version, find(id)?.version ?? ""),
      );
      for (const { id } of there) delete sent[id];
      if (there.length > 0) remember();
      return list.filter((entry) => !there.includes(entry));
    },
    forget(id) {
      delete sent[id];
      remember();
    },
    stop() {
      waiting = null;
    },
  };
}
