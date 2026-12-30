// The marketplace: a list of plugins that were looked at, made by GitHub from the repository
// getfreefall/marketplace. Read when somebody opens Settings > Plugins > Browse, and twice a day while a
// plugin from there is installed, for newer versions and for those that were taken off.
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

const PLACE = (
  process.env.FREEFALL_MARKET ||
  "https://raw.githubusercontent.com/getfreefall/marketplace/published"
).replace(/\/+$/, "");
const WAIT_MS = 15_000;
const DOWNLOAD_MS = 90_000;
const MOST_LIST = 5_000_000;
const MOST_PICTURE = 2_000_000;
const MOST_PLUGIN = 20_000_000;
/** So long an answer is new enough for somebody who looks around. */
const FRESH_MS = 5 * 60_000;
const ROUND_MS = 12 * 60 * 60_000;
const FIRST_ROUND_MS = 60_000;

const ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
const VERSION = /^\d+\.\d+\.\d+$/;
/** A file next to the list, never a path or another address. */
const FILE = /^[\w-][\w.-]*$/;
const PICTURE = /\.(?:png|jpe?g|webp|gif)$/i;
const text = (value, most = 400) => (typeof value === "string" ? value.slice(0, most) : "");
const list = (value) => (Array.isArray(value) ? value : []);

export function isNewer(version, than) {
  if (!VERSION.test(version)) return false;
  if (!VERSION.test(than)) return true;
  const [left, right] = [version, than].map((entry) => entry.split(".").map(Number));
  const at = left.findIndex((number, index) => number !== right[index]);
  return at !== -1 && left[at] > right[at];
}

/** Only what we know of, in the form we expect: the list comes from outside. */
export function readList(raw) {
  if (raw?.format !== 1) throw new Error("This Freefall is too old for the marketplace. Update it");
  return {
    plugins: list(raw.plugins).flatMap((entry) =>
      ID.test(entry?.id) &&
      VERSION.test(entry.version) &&
      FILE.test(entry.file) &&
      /^[0-9a-f]{64}$/.test(entry.sha256)
        ? [
            {
              id: entry.id,
              name: text(entry.name, 60) || entry.id,
              description: text(entry.description),
              version: entry.version,
              maker: text(entry.maker, 60),
              updated: text(entry.updated, 10),
              file: entry.file,
              sha256: entry.sha256,
              picture:
                FILE.test(entry.picture) && PICTURE.test(entry.picture) ? entry.picture : null,
              can: {
                program: entry.can?.program === true,
                agents: entry.can?.agents === true,
                internet: entry.can?.internet === true,
                addresses: list(entry.can?.addresses)
                  .map((name) => text(name, 100))
                  .slice(0, 20),
              },
            },
          ]
        : [],
    ),
    blocked: list(raw.blocked).flatMap((entry) =>
      ID.test(entry?.id)
        ? [
            {
              id: entry.id,
              reason: text(entry.reason) || "It was taken off the marketplace",
              // Without versions: all of them.
              versions: Array.isArray(entry.versions) ? entry.versions.map(String) : null,
            },
          ]
        : [],
    ),
  };
}

async function get(name, most, ms = WAIT_MS) {
  let response;
  try {
    response = await fetch(`${PLACE}/${name}`, { signal: AbortSignal.timeout(ms) });
  } catch {
    throw new Error("The marketplace does not answer. Are you online?");
  }
  if (response.status === 404) throw new Error("The marketplace is not open yet");
  if (!response.ok) throw new Error(`The marketplace does not work now (${response.status})`);
  const parts = [];
  let size = 0;
  for await (const part of response.body) {
    size += part.length;
    if (size > most) throw new Error("The marketplace sent something that is too big");
    parts.push(part);
  }
  return Buffer.concat(parts);
}

/** `inUse` says whether a plugin from there is installed, `changed` hears of a new list. */
export function makeMarket({ home, write, inUse, changed }) {
  const file = NodePath.join(home, "market-list.json");
  let known = { plugins: [], blocked: [] };
  let read = 0;
  try {
    known = readList(JSON.parse(NodeFS.readFileSync(file, "utf8")));
  } catch {
    // Never read before, or from another version: the next round brings it.
  }
  let asking;
  const refresh = () =>
    (asking ??= (async () => {
      const bytes = (await get("list.json", MOST_LIST)).toString("utf8");
      known = readList(JSON.parse(bytes));
      write(file, bytes);
      read = Date.now();
      changed();
    })().finally(() => (asking = undefined)));

  const find = (id) => {
    const entry = known.plugins.find((plugin) => plugin.id === id);
    if (!entry) throw new Error("That plugin is not in the marketplace any more");
    return entry;
  };
  const timers = [];
  const round = () => {
    if (inUse()) refresh().catch(() => {}); // Offline: the next round is soon enough.
  };
  return {
    /** What there is. The last one we read when there is no line, with the reason. */
    async list() {
      let problem = null;
      if (Date.now() - read > FRESH_MS) {
        await refresh().catch((error) => (problem = error.message));
      }
      return { plugins: known.plugins, problem };
    },
    /** Its entry in the last list, or null. */
    find: (id) => known.plugins.find((plugin) => plugin.id === id) ?? null,
    async picture(id) {
      const { picture } = find(id);
      if (picture === null) throw new Error("It has no picture");
      return { name: picture, bytes: await get(picture, MOST_PICTURE) };
    },
    /** The plugin's file, but only when it is exactly the one that was looked at. */
    async download(id) {
      const { file: name, sha256, version } = find(id);
      const bytes = await get(name, MOST_PLUGIN, DOWNLOAD_MS);
      if (NodeCrypto.createHash("sha256").update(bytes).digest("hex") !== sha256) {
        throw new Error("The file is not the one that was checked, so it was not added");
      }
      return { bytes, version };
    },
    newer(id, version) {
      const entry = known.plugins.find((plugin) => plugin.id === id);
      return entry && isNewer(entry.version, version) ? entry.version : null;
    },
    /** Why a plugin may not run any more, or null. */
    blocked(id, version) {
      const entry = known.blocked.find(
        ({ id: other, versions }) =>
          other === id && (versions === null || versions.includes(version)),
      );
      return entry ? entry.reason : null;
    },
    start() {
      timers.push(setTimeout(round, FIRST_ROUND_MS), setInterval(round, ROUND_MS));
    },
    stop() {
      timers.forEach(clearTimeout);
    },
  };
}
